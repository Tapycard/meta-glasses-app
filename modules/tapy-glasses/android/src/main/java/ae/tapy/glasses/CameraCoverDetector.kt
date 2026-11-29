package ae.tapy.glasses

// "Is the glasses camera covered?" for the video call.
//
// Meta's glasses stop capturing by themselves when the capture light is covered (and disable the
// camera if it is tampered with), but the DAT SDK gives apps no "light covered" signal. So we look
// at what actually arrives:
//  - no frames for STALL_MS (the glasses stopped / paused the stream), or
//  - frames that stay almost black and flat for DARK_MS (the light sits next to the lens, so
//    covering one usually covers both).
// Back to normal after CLEAR_MS of real pictures. Frames are only measured, never kept.
internal class CameraCoverDetector(
  // 25 Nov: glasses frames arrive in bursts over Bluetooth and rooms can be dim, so the old 3 s /
  // brightness 24 limits fired all the time (video muted and back, "camera covered" flashing).
  private val stallMs: Long = 8000,
  private val darkMs: Long = 3000,
  private val clearMs: Long = 600,
) {
  var blocked = false
    private set

  private var lastFrameAt = 0L // 0 = no frame yet (the stream is still starting: not "covered")
  private var darkSince = 0L
  private var clearSince = 0L

  fun reset() {
    blocked = false
    lastFrameAt = 0L
    darkSince = 0L
    clearSince = 0L
  }

  // Returns true when [blocked] changed.
  fun onFrame(y: ByteArray, width: Int, height: Int, now: Long): Boolean {
    lastFrameAt = now
    val dark = isDark(y, width, height)
    val before = blocked
    if (dark) {
      clearSince = 0L
      if (darkSince == 0L) darkSince = now
      if (!blocked && now - darkSince >= darkMs) blocked = true
    } else {
      darkSince = 0L
      if (clearSince == 0L) clearSince = now
      if (blocked && now - clearSince >= clearMs) blocked = false
    }
    return blocked != before
  }

  // Called about once a second. Returns true when [blocked] changed.
  fun onTick(now: Long): Boolean {
    if (blocked || lastFrameAt == 0L) return false
    if (now - lastFrameAt < stallMs) return false
    blocked = true
    clearSince = 0L
    return true
  }

  companion object {
    private const val DARK_MEAN = 16 // 0..255 brightness: a covered lens is near black, a dim room is not
    private const val FLAT_SPREAD = 8 // average distance from the mean: a covered lens is flat

    // Samples the brightness (Y) plane of an I420 frame on an 8-pixel grid.
    fun isDark(y: ByteArray, width: Int, height: Int): Boolean {
      if (width <= 0 || height <= 0 || y.size < width * height) return false
      var sum = 0L
      var n = 0
      var row = 0
      while (row < height) {
        var col = 0
        val base = row * width
        while (col < width) {
          sum += (y[base + col].toInt() and 0xFF)
          n++
          col += 8
        }
        row += 8
      }
      if (n == 0) return false
      val mean = (sum / n).toInt()
      if (mean >= DARK_MEAN) return false
      var spread = 0L
      row = 0
      while (row < height) {
        var col = 0
        val base = row * width
        while (col < width) {
          spread += kotlin.math.abs((y[base + col].toInt() and 0xFF) - mean)
          col += 8
        }
        row += 8
      }
      return spread / n < FLAT_SPREAD
    }
  }
}
