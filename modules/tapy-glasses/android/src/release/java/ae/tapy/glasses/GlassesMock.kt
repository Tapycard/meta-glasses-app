package ae.tapy.glasses

import android.content.Context

// Release builds do not ship Mock Device Kit.
internal object GlassesMock {
  const val AVAILABLE = false

  fun isActive(): Boolean = false

  @Suppress("UNUSED_PARAMETER")
  fun run(context: Context, action: String, value: Int?): String? =
    "Mock Device Kit is only available in debug builds"
}
