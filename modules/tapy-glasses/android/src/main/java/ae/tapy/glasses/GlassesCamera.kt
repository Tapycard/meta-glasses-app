package ae.tapy.glasses

import android.graphics.ImageFormat
import android.graphics.Rect
import android.graphics.YuvImage
import android.util.Base64
import android.util.Log
import com.meta.wearable.dat.camera.Camera
import com.meta.wearable.dat.camera.addCamera
import com.meta.wearable.dat.camera.removeCamera
import com.meta.wearable.dat.camera.types.StreamConfiguration
import com.meta.wearable.dat.camera.types.VideoFrame
import com.meta.wearable.dat.camera.types.VideoQuality
import com.meta.wearable.dat.core.session.DeviceSession
import java.io.ByteArrayOutputStream
import com.meta.wearable.dat.camera.types.StreamError
import com.meta.wearable.dat.camera.types.StreamState
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

// Glasses camera for Aman Awareness and video calls (CLAUDE.md: GlassesCameraSource). Only the
// newest frame is kept, in memory, and encoded to JPEG when JS asks for it. Frames are never
// written to disk.
//
// The camera is a capability on the shared glasses session (GlassesLink). Starting the camera
// attaches it; stopping it detaches it and leaves the session (the glasses connection) open.
// If the session drops while the camera is wanted, the camera re-attaches once it is STARTED again.
//
// Raw frames are I420 (as in Meta's CameraAccess sample): converted to NV21 for YuvImage.
internal class GlassesCamera(private val onChange: (Map<String, Any?>) -> Unit) : GlassesLink.Listener {
  private class Frame(val i420: ByteArray, val width: Int, val height: Int, val receivedAt: Long)

  // root lives while the app wants the camera (watchdog); each attached camera gets its own scope.
  private var root: CoroutineScope? = null
  private var cameraScope: CoroutineScope? = null
  private var camera: Camera? = null
  private var frameRate = 7

  @Volatile private var latest: Frame? = null
  @Volatile private var streamState = "STOPPED"
  @Volatile private var lastError: String? = null
  @Volatile private var framesReceived = 0L
  @Volatile private var attempts = 0
  @Volatile private var streamStartedAt = 0L
  @Volatile private var lastFrameAt = 0L
  @Volatile private var lastOpenAt = 0L

  fun snapshot(): Map<String, Any?> {
    val f = latest
    val link = GlassesLink.snapshot()
    return mapOf(
      "session" to link["session"],
      "stream" to streamState,
      "error" to (lastError ?: link["error"] as String?),
      "framesReceived" to framesReceived,
      "attempts" to attempts,
      "width" to f?.width,
      "height" to f?.height,
      "lastFrameAgeMs" to f?.let { System.currentTimeMillis() - it.receivedAt },
    )
  }

  @Synchronized
  fun start(frameRate: Int) {
    if (root != null) {
      // Already on (e.g. Awareness at a low rate, then a video call needs 15 fps): re-attach faster.
      if (frameRate > this.frameRate) {
        this.frameRate = frameRate
        reattach("Switching to video call quality.")
      } else if (camera == null) {
        ensureLink()
      }
      return
    }
    this.frameRate = frameRate
    lastError = null
    framesReceived = 0
    attempts = 0
    latest = null
    val r = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    root = r
    GlassesLink.addListener(this) // attaches at once when the session is already STARTED
    ensureLink()
    r.launch {
      while (true) {
        delay(2_000)
        val now = System.currentTimeMillis()
        if (camera == null) {
          // No session yet / it dropped: ask again (GlassesLink ignores this while it is opening).
          if (now - lastOpenAt > RETRY_MS) ensureLink()
          continue
        }
        val since = maxOf(lastFrameAt, streamStartedAt)
        if (streamStartedAt > 0 && now - since > NO_FRAME_MS) reattach("No video from the glasses. Retrying.")
      }
    }
  }

  private fun ensureLink() {
    lastOpenAt = System.currentTimeMillis()
    GlassesLink.open()
    GlassesLink.started()?.let { onSessionStarted(it) }
  }

  // --- GlassesLink.Listener ---

  @Synchronized
  override fun onSessionStarted(session: DeviceSession) {
    if (root == null || camera != null) return
    attach(session)
  }

  @Synchronized
  override fun onSessionStopped() {
    if (camera == null) return
    // The session is gone and its camera with it; no removeCamera on a stopped session.
    dropCamera(stopCamera = false)
    if (root != null) lastError = "Glasses disconnected. Reconnecting."
    onChange(snapshot())
  }

  private fun attach(session: DeviceSession) {
    attempts++
    // LOW = 360 x 640: enough for analysis and calls, and steadier over Bluetooth.
    session.addCamera(StreamConfiguration(videoQuality = VideoQuality.LOW, frameRate = frameRate))
      .onSuccess { cam ->
        camera = cam
        val s = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        cameraScope = s
        s.launch { cam.stream.videoStream.collect { keep(it) } }
        s.launch {
          cam.stream.state.collect {
            streamState = it.name
            if (it == StreamState.PAUSED) lastError = "Paused on the glasses. Tap the glasses to resume."
            if (it == StreamState.STREAMING && lastError?.startsWith("Paused") == true) lastError = null
            onChange(snapshot())
          }
        }
        s.launch {
          cam.stream.errorStream.collect {
            lastError = it.description
            onChange(snapshot())
            if (it == StreamError.CRITICAL_STREAM_ERROR) reattach(it.description)
          }
        }
        streamStartedAt = System.currentTimeMillis()
        cam.stream.start().onFailure { e, _ ->
          lastError = e.description
          onChange(snapshot())
        }
      }
      .onFailure { e, _ ->
        Log.w(TAG, "addCamera failed ${e.name}: ${e.description}")
        lastError = e.description
        onChange(snapshot())
      }
  }

  // Remove and add the camera again on the same session (stalled stream, new frame rate).
  @Synchronized
  private fun reattach(reason: String) {
    lastError = reason
    dropCamera(stopCamera = true)
    onChange(snapshot())
    if (root == null) return
    val session = GlassesLink.started()
    if (session != null) attach(session) else ensureLink()
  }

  private fun dropCamera(stopCamera: Boolean) {
    val cam = camera
    camera = null
    cameraScope?.cancel()
    cameraScope = null
    latest = null
    streamStartedAt = 0
    streamState = "STOPPED"
    if (!stopCamera || cam == null) return
    try {
      cam.stop()
    } catch (e: Exception) {
      Log.w(TAG, "camera stop failed", e)
    }
    // Detach so a later addCamera on the same session succeeds.
    GlassesLink.started()?.removeCamera()?.onFailure { e, _ -> Log.w(TAG, "removeCamera: ${e.description}") }
  }

  private fun keep(frame: VideoFrame) {
    if (frame.isCompressed) return // we ask for decoded frames; ignore anything else
    val buffer = frame.buffer.duplicate()
    val bytes = ByteArray(buffer.remaining())
    buffer.get(bytes)
    val now = System.currentTimeMillis()
    latest = Frame(bytes, frame.width, frame.height, now)
    lastFrameAt = now
    framesReceived++
    // During a glasses video call every frame also goes to the call (memory only).
    if (AgoraCall.publishingGlasses) AgoraCall.pushI420(bytes, frame.width, frame.height)
    // Fast on-device detection (Aman Awareness), when enabled; skips frames while busy.
    GlassesDetector.submit(bytes, frame.width, frame.height, now)
    if (framesReceived == 1L) {
      lastError = null
      onChange(snapshot())
    }
  }

  // Stops the camera only. The glasses session (the connection) stays open.
  @Synchronized
  fun stop() {
    val r = root
    root = null
    GlassesLink.removeListener(this)
    dropCamera(stopCamera = true)
    r?.cancel()
    onChange(snapshot())
  }

  private companion object {
    const val TAG = "TapyGlasses"
    const val RETRY_MS = 3_000L
    const val NO_FRAME_MS = 15_000L
  }

  private val photoBusy = java.util.concurrent.atomic.AtomicBoolean(false)

  // Sharper picture for "describe" and questions (30 Nov): a still photo taken while the video
  // stream runs (Stream.capturePhoto, DAT 1.0.1, not experimental), scaled to maxSide, faces
  // pixelated, as base64 JPEG. Returns {error} instead when it cannot (stream not running, capture
  // failed, face check failed); the app then uses the latest video frame. Kept in memory only.
  suspend fun photoJpeg(maxSide: Int, quality: Int): Map<String, Any?> {
    val cam = camera ?: return mapOf("error" to "no camera")
    if (streamState != StreamState.STREAMING.name) return mapOf("error" to "stream $streamState")
    if (!photoBusy.compareAndSet(false, true)) return mapOf("error" to "busy")
    val started = System.currentTimeMillis()
    try {
      val result = kotlinx.coroutines.withTimeoutOrNull(5000L) { cam.stream.capturePhoto() } ?: return mapOf("error" to "timeout")
      var photo: com.meta.wearable.dat.camera.types.PhotoData? = null
      var failure: String? = null
      result.onSuccess { photo = it }.onFailure { error, _ -> failure = error.toString() }
      val p = photo ?: return mapOf("error" to (failure ?: "capture failed"))
      val raw: android.graphics.Bitmap = when (p) {
        is com.meta.wearable.dat.camera.types.PhotoData.Bitmap -> p.bitmap
        is com.meta.wearable.dat.camera.types.PhotoData.HEIC -> {
          val buf = p.data.duplicate()
          val bytes = ByteArray(buf.remaining()).also { buf.get(it) }
          android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return mapOf("error" to "decode failed")
        }
        else -> return mapOf("error" to "unknown photo type")
      }
      val scale = minOf(1f, maxSide.toFloat() / maxOf(raw.width, raw.height))
      val sized = if (scale < 1f) android.graphics.Bitmap.createScaledBitmap(raw, (raw.width * scale).toInt(), (raw.height * scale).toInt(), true) else raw
      val safe = FaceBlur.blurBitmap(sized) ?: return mapOf("error" to "face check failed")
      // Keep it under the server limit (~300 KB): lower the quality if needed.
      var q = quality.coerceIn(40, 95)
      var bytes: ByteArray
      while (true) {
        val out = ByteArrayOutputStream()
        safe.compress(android.graphics.Bitmap.CompressFormat.JPEG, q, out)
        bytes = out.toByteArray()
        if (bytes.size <= 280_000 || q <= 45) break
        q -= 10
      }
      Log.i(TAG, "photo ${raw.width}x${raw.height} -> ${safe.width}x${safe.height} q$q ${bytes.size / 1024} KB in ${System.currentTimeMillis() - started} ms")
      return mapOf(
        "jpegBase64" to Base64.encodeToString(bytes, Base64.NO_WRAP),
        "width" to safe.width,
        "height" to safe.height,
        "ms" to (System.currentTimeMillis() - started),
      )
    } catch (t: Throwable) {
      Log.w(TAG, "photo failed", t)
      return mapOf("error" to (t.message ?: "photo failed"))
    } finally {
      photoBusy.set(false)
    }
  }

  // Newest frame as base64 JPEG, or null if none is fresh (older than maxAgeMs).
  fun latestJpeg(quality: Int, maxAgeMs: Long): Map<String, Any?>? {
    val f = latest ?: return null
    val age = System.currentTimeMillis() - f.receivedAt
    if (age > maxAgeMs) return null
    val expected = f.width * f.height * 3 / 2
    if (f.i420.size < expected) return null
    // Faces of people nearby are pixelated in every picture (preview, analysis, call screen).
    val nv21 = i420ToNv21(FaceBlur.blurNow(f.i420, f.width, f.height), f.width, f.height)
    val out = ByteArrayOutputStream()
    YuvImage(nv21, ImageFormat.NV21, f.width, f.height, null)
      .compressToJpeg(Rect(0, 0, f.width, f.height), quality.coerceIn(30, 95), out)
    return mapOf(
      "jpegBase64" to Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP),
      "width" to f.width,
      "height" to f.height,
      "capturedAt" to f.receivedAt,
    )
  }

  // I420 (Y plane, U plane, V plane) -> NV21 (Y plane, then interleaved V,U).
  private fun i420ToNv21(input: ByteArray, width: Int, height: Int): ByteArray {
    val size = width * height
    val quarter = size / 4
    val output = ByteArray(size + quarter * 2)
    System.arraycopy(input, 0, output, 0, size)
    for (i in 0 until quarter) {
      output[size + i * 2] = input[size + quarter + i] // V
      output[size + i * 2 + 1] = input[size + i] // U
    }
    return output
  }
}
