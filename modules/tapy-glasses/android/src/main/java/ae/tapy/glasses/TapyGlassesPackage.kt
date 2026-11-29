package ae.tapy.glasses

import android.app.Activity
import android.app.Application
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.util.Log
import com.meta.wearable.dat.core.Wearables
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener
import java.lang.ref.WeakReference

class TapyGlassesPackage : Package {
  override fun createApplicationLifecycleListeners(context: Context?): List<ApplicationLifecycleListener> =
    listOf(object : ApplicationLifecycleListener {
      override fun onCreate(application: Application) {
        TapyGlassesInitializer.initialize(application)
      }
    })

  // Meta AI can start registration itself and hand it to us through an intent.
  // DAT asks for handleIntent in both onCreate and onNewIntent; it ignores unrelated intents.
  override fun createReactActivityLifecycleListeners(activityContext: Context?): List<ReactActivityLifecycleListener> =
    listOf(object : ReactActivityLifecycleListener {
      private var activityRef = WeakReference<Activity>(null)

      override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
        activityRef = WeakReference(activity)
        handleRegistrationIntent(activity, activity.intent)
      }

      override fun onNewIntent(intent: Intent): Boolean {
        activityRef.get()?.let { handleRegistrationIntent(it, intent) }
        // Let the rest of the app (deep links) see the intent too.
        return false
      }
    })

  private fun handleRegistrationIntent(activity: Activity, intent: Intent?) {
    if (intent == null || !TapyGlassesInitializer.initialized) return
    Wearables.handleIntent(intent) { request ->
      request.continueRegistration(activity)
        .onFailure { e, _ -> Log.e(TAG, "continueRegistration failed: ${e.description}") }
    }.onFailure { e, _ -> Log.e(TAG, "handleIntent failed: ${e.description}") }
  }

  private companion object {
    const val TAG = "TapyGlasses"
  }
}
