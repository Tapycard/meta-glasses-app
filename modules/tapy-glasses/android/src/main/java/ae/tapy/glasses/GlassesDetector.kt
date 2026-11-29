package ae.tapy.glasses

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import android.os.SystemClock
import android.util.Log
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import org.tensorflow.lite.Interpreter

// Fast on-device object detection on the glasses frames (approved 19 Nov: "use an in-app model to
// make it faster"). EfficientDet-Lite0 (COCO, 320x320 RGB uint8, 4.5 MB) runs on the phone, a few
// times a second, with no network. Only the raw model outputs go to JS, where the same tested
// code as the on-device test screen (onDevice/detections.ts) turns them into warnings, through
// the same event rules. Frames stay in memory; nothing is stored or sent.
internal object GlassesDetector {
  private const val TAG = "TapyDetector"
  private const val MODEL = "efficientdet_lite0.tflite"
  private const val SIZE = 320
  private const val MIN_GAP_MS = 150L // at most ~6 detections a second

  private var interpreter: Interpreter? = null
  private val executor = Executors.newSingleThreadExecutor()
  private val busy = AtomicBoolean(false)
  private val input: ByteBuffer = ByteBuffer.allocateDirect(SIZE * SIZE * 3).order(ByteOrder.nativeOrder())

  @Volatile var enabled = false
  @Volatile private var lastStart = 0L
  @Volatile private var latest: Map<String, Any?>? = null
  @Volatile private var seq = 0
  @Volatile var error: String? = null
    private set

  @Synchronized
  fun enable(context: Context): Boolean {
    if (interpreter == null) {
      try {
        val bytes = context.assets.open(MODEL).use { it.readBytes() }
        val model = ByteBuffer.allocateDirect(bytes.size).order(ByteOrder.nativeOrder())
        model.put(bytes)
        model.rewind()
        interpreter = Interpreter(model, Interpreter.Options().setNumThreads(4))
        error = null
      } catch (t: Throwable) {
        error = t.message ?: t.toString()
        Log.e(TAG, "model load failed", t)
        return false
      }
    }
    enabled = true
    return true
  }

  fun disable() {
    enabled = false
    latest = null
  }

  // Newest result: {seq, at (frame time, ms), inferenceMs, outputs: [[...], ...]} or null.
  fun latest(): Map<String, Any?>? = latest

  // Called for every glasses frame; runs only when the previous detection has finished.
  fun submit(i420: ByteArray, width: Int, height: Int, capturedAt: Long) {
    if (!enabled || interpreter == null) return
    val now = SystemClock.elapsedRealtime()
    if (now - lastStart < MIN_GAP_MS) return
    if (!busy.compareAndSet(false, true)) return
    lastStart = now
    executor.execute {
      try {
        run(i420, width, height, capturedAt)
      } catch (t: Throwable) {
        error = t.message ?: t.toString()
        Log.w(TAG, "detection failed", t)
      } finally {
        busy.set(false)
      }
    }
  }

  private val lock = Any()

  private fun run(i420: ByteArray, width: Int, height: Int, capturedAt: Long) {
    synchronized(lock) {
      val interp = interpreter ?: return
      fillInput(i420, width, height)
      latest = infer(interp, capturedAt)
    }
  }

  // Phone camera (no glasses): one JPEG photo, checked right away. Blocking; background thread.
  fun detectJpeg(base64: String, capturedAt: Long): Map<String, Any?>? {
    val interp = interpreter ?: return null
    val bytes = Base64.decode(base64, Base64.DEFAULT)
    val photo = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return null
    val scaled = Bitmap.createScaledBitmap(photo, SIZE, SIZE, true)
    val pixels = IntArray(SIZE * SIZE)
    scaled.getPixels(pixels, 0, SIZE, 0, 0, SIZE, SIZE)
    if (scaled !== photo) scaled.recycle()
    photo.recycle()
    synchronized(lock) {
      input.rewind()
      for (p in pixels) {
        input.put(((p shr 16) and 0xFF).toByte())
        input.put(((p shr 8) and 0xFF).toByte())
        input.put((p and 0xFF).toByte())
      }
      return infer(interp, capturedAt)
    }
  }

  private fun infer(interp: Interpreter, capturedAt: Long): Map<String, Any?> {
    val outputs = HashMap<Int, Any>()
    val arrays = ArrayList<FloatArray>()
    for (i in 0 until interp.outputTensorCount) {
      val count = interp.getOutputTensor(i).shape().fold(1) { a, b -> a * b }
      val buffer = ByteBuffer.allocateDirect(count * 4).order(ByteOrder.nativeOrder())
      outputs[i] = buffer
      arrays.add(FloatArray(count))
    }
    val started = SystemClock.elapsedRealtime()
    input.rewind()
    interp.runForMultipleInputsOutputs(arrayOf<Any>(input), outputs)
    val inferenceMs = SystemClock.elapsedRealtime() - started
    val lists = arrays.mapIndexed { i, arr ->
      val b = outputs[i] as ByteBuffer
      b.rewind()
      b.asFloatBuffer().get(arr)
      arr.map { it.toDouble() }
    }
    seq++
    return mapOf("seq" to seq, "at" to capturedAt, "inferenceMs" to inferenceMs, "outputs" to lists)
  }

  // I420 -> 320x320 RGB (stretched, nearest neighbour), as the model expects.
  private fun fillInput(data: ByteArray, width: Int, height: Int) {
    val cw = (width + 1) / 2
    val uOff = width * height
    val vOff = uOff + cw * ((height + 1) / 2)
    input.rewind()
    for (y in 0 until SIZE) {
      val sy = y * height / SIZE
      for (x in 0 until SIZE) {
        val sx = x * width / SIZE
        val yy = (data[sy * width + sx].toInt() and 0xFF) - 16
        val ci = (sy / 2) * cw + sx / 2
        val u = (data[uOff + ci].toInt() and 0xFF) - 128
        val v = (data[vOff + ci].toInt() and 0xFF) - 128
        val c = 1.164f * yy
        input.put(clamp(c + 1.596f * v))
        input.put(clamp(c - 0.392f * u - 0.813f * v))
        input.put(clamp(c + 2.017f * u))
      }
    }
  }

  private fun clamp(f: Float): Byte = f.toInt().coerceIn(0, 255).toByte()
}
