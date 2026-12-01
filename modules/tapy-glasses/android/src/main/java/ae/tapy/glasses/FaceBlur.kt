package ae.tapy.glasses

import android.graphics.Rect
import android.util.Log
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.face.FaceDetection
import com.google.mlkit.vision.face.FaceDetectorOptions
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

// Privacy for people near the wearer: faces in the glasses video are pixelated BEFORE a frame
// leaves the phone in a video call, and in every picture shown on screen or sent for analysis. On-device (ML Kit, bundled model), nothing is stored.
// Detection runs on its own thread on the newest frame; every outgoing frame is blurred with the
// latest face boxes, grown by a margin so a moving head stays covered between detections.
internal object FaceBlur {
  private const val TAG = "TapyFaceBlur"
  private const val BOX_TTL_MS = 700L // forget boxes this old (no fresh detection)
  private const val FRESH_MS = 250L // boxes this new are reused for pictures without detecting again
  private const val MARGIN = 0.35f // grow each face box by 35% on every side

  private val detector by lazy {
    FaceDetection.getClient(
      FaceDetectorOptions.Builder()
        .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_FAST)
        .setMinFaceSize(0.06f)
        .build(),
    )
  }
  private val executor = Executors.newSingleThreadExecutor()
  private val busy = AtomicBoolean(false)

  @Volatile private var boxes: List<Rect> = emptyList()
  @Volatile private var boxesAt = 0L
  @Volatile var facesBlurred = 0L
    private set

  // Returns the frame with faces pixelated (a copy), or the same array when no face is known.
  fun apply(i420: ByteArray, width: Int, height: Int): ByteArray {
    detectAsync(i420, width, height)
    val known = if (System.currentTimeMillis() - boxesAt < BOX_TTL_MS) boxes else emptyList()
    if (known.isEmpty()) return i420
    val out = i420.copyOf()
    for (box in known) pixelate(out, width, height, grow(box, width, height))
    facesBlurred++
    return out
  }

  // For pictures shown on screen or sent for analysis (JPEG path, background thread): uses the
  // face boxes from the last detection if they are fresh, otherwise detects now (waits up to
  // 400 ms). Returns a blurred copy, or the same array when there is no face.
  fun blurNow(i420: ByteArray, width: Int, height: Int): ByteArray {
    var known = if (System.currentTimeMillis() - boxesAt < FRESH_MS) boxes else null
    if (known == null) {
      known = try {
        val image = InputImage.fromByteArray(i420ToNv21(i420, width, height), width, height, 0, InputImage.IMAGE_FORMAT_NV21)
        val faces = Tasks.await(detector.process(image), 400, TimeUnit.MILLISECONDS)
        faces.map { Rect(it.boundingBox) }.also {
          boxes = it
          boxesAt = System.currentTimeMillis()
        }
      } catch (t: Throwable) {
        Log.w(TAG, "face detection (picture) failed", t)
        // Unsure: keep the last boxes for a little longer rather than show a face.
        if (System.currentTimeMillis() - boxesAt < BOX_TTL_MS) boxes else emptyList()
      }
    }
    if (known.isEmpty()) return i420
    val out = i420.copyOf()
    for (box in known) pixelate(out, width, height, grow(box, width, height))
    facesBlurred++
    return out
  }

  // For full-resolution photos (describe / questions). Detects on the photo itself and returns a
  // copy with faces pixelated, or null when detection failed (the caller then uses the video
  // frame instead, so an unblurred face never leaves the phone).
  fun blurBitmap(src: android.graphics.Bitmap): android.graphics.Bitmap? {
    val faces = try {
      Tasks.await(detector.process(InputImage.fromBitmap(src, 0)), 1500, TimeUnit.MILLISECONDS)
    } catch (t: Throwable) {
      Log.w(TAG, "face detection (photo) failed", t)
      return null
    }
    val out = src.copy(android.graphics.Bitmap.Config.ARGB_8888, true) ?: return null
    if (faces.isEmpty()) return out
    val canvas = android.graphics.Canvas(out)
    val paint = android.graphics.Paint().apply { isFilterBitmap = false }
    for (face in faces) {
      val box = grow(Rect(face.boundingBox), out.width, out.height)
      if (box.width() < 2 || box.height() < 2) continue
      // Pixelate: shrink the face area to ~5 blocks across, then draw it back without smoothing.
      val region = android.graphics.Bitmap.createBitmap(out, box.left, box.top, box.width(), box.height())
      val blocks = 5
      val tiny = android.graphics.Bitmap.createScaledBitmap(region, blocks, maxOf(1, blocks * box.height() / box.width()), true)
      canvas.drawBitmap(tiny, null, box, paint)
      region.recycle()
      tiny.recycle()
    }
    facesBlurred++
    return out
  }

  fun reset() {
    boxes = emptyList()
    boxesAt = 0
  }

  private fun detectAsync(i420: ByteArray, width: Int, height: Int) {
    if (!busy.compareAndSet(false, true)) return
    try {
      val image = InputImage.fromByteArray(i420ToNv21(i420, width, height), width, height, 0, InputImage.IMAGE_FORMAT_NV21)
      detector.process(image)
        .addOnSuccessListener(executor) { faces ->
          boxes = faces.map { Rect(it.boundingBox) }
          boxesAt = System.currentTimeMillis()
        }
        .addOnFailureListener(executor) { Log.w(TAG, "face detection failed", it) }
        .addOnCompleteListener(executor) { busy.set(false) }
    } catch (t: Throwable) {
      busy.set(false)
      Log.w(TAG, "face detection error", t)
    }
  }

  private fun grow(r: Rect, width: Int, height: Int): Rect {
    val dx = (r.width() * MARGIN).toInt()
    val dy = (r.height() * MARGIN).toInt()
    return Rect((r.left - dx).coerceAtLeast(0), (r.top - dy).coerceAtLeast(0), (r.right + dx).coerceAtMost(width), (r.bottom + dy).coerceAtMost(height))
  }

  // Big blocks (about 1/5 of the face) so nobody can be recognised.
  private fun pixelate(data: ByteArray, width: Int, height: Int, box: Rect) {
    if (box.width() < 2 || box.height() < 2) return
    val block = maxOf(8, maxOf(box.width(), box.height()) / 5) and 0x7FFFFFFE // even, for chroma
    val cw = (width + 1) / 2
    val ch = (height + 1) / 2
    val uOffset = width * height
    val vOffset = uOffset + cw * ch
    var by = box.top - box.top % 2
    while (by < box.bottom) {
      var bx = box.left - box.left % 2
      while (bx < box.right) {
        val x1 = minOf(bx + block, box.right, width)
        val y1 = minOf(by + block, box.bottom, height)
        fillAverage(data, 0, width, bx, by, x1, y1)
        fillAverage(data, uOffset, cw, bx / 2, by / 2, (x1 + 1) / 2, (y1 + 1) / 2)
        fillAverage(data, vOffset, cw, bx / 2, by / 2, (x1 + 1) / 2, (y1 + 1) / 2)
        bx += block
      }
      by += block
    }
  }

  private fun fillAverage(data: ByteArray, offset: Int, stride: Int, x0: Int, y0: Int, x1: Int, y1: Int) {
    if (x1 <= x0 || y1 <= y0) return
    var sum = 0L
    for (y in y0 until y1) for (x in x0 until x1) sum += data[offset + y * stride + x].toInt() and 0xFF
    val avg = (sum / ((x1 - x0) * (y1 - y0))).toByte()
    for (y in y0 until y1) for (x in x0 until x1) data[offset + y * stride + x] = avg
  }

  private fun i420ToNv21(input: ByteArray, width: Int, height: Int): ByteArray {
    val size = width * height
    val cw = (width + 1) / 2
    val ch = (height + 1) / 2
    val quarter = cw * ch
    val output = ByteArray(size + quarter * 2)
    System.arraycopy(input, 0, output, 0, size)
    for (i in 0 until quarter) {
      output[size + i * 2] = input[size + quarter + i] // V
      output[size + i * 2 + 1] = input[size + i] // U
    }
    return output
  }
}
