package ae.tapy.glasses

import android.app.Application
import android.util.Log
import com.meta.wearable.dat.core.Wearables
import com.meta.wearable.dat.core.types.WearablesError

// DAT must be initialized once at app launch, before any other Wearables call.
internal object TapyGlassesInitializer {
  private const val TAG = "TapyGlasses"

  @Volatile
  var initialized = false
    private set

  @Volatile
  var error: String? = null
    private set

  fun initialize(application: Application) {
    Wearables.initialize(application)
      .onSuccess {
        initialized = true
        Log.i(TAG, "DAT initialized (devMode=${Wearables.isDevMode})")
      }
      .onFailure { e, _ ->
        if (e == WearablesError.ALREADY_INITIALIZED) {
          initialized = true
        } else {
          error = e.description
          Log.e(TAG, "DAT initialize failed: ${e.description}")
        }
      }
  }
}
