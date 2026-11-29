package ae.tapy.glasses

import android.util.Log
import com.meta.wearable.dat.core.session.DeviceSession
import com.meta.wearable.dat.inputs.Inputs
import com.meta.wearable.dat.inputs.addInputs
import com.meta.wearable.dat.inputs.removeInputs
import com.meta.wearable.dat.inputs.types.InputEvent
import com.meta.wearable.dat.inputs.types.InputSource
import com.meta.wearable.dat.inputs.types.InputsConfiguration
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

// The capture button on the glasses (DAT Inputs, experimental: dev / beta release channels only).
// Attached to the shared glasses session (GlassesLink) whenever it is STARTED, so the button works
// whether the camera is on or off. Only the capture button is requested; the glasses report
// SHORT_PRESS / HOLD / DOUBLE_PRESS themselves. What a press does is decided in JS
// (src/glasses/captureButton.ts); this only forwards it.
internal class GlassesInputs(
  private val onPress: (Map<String, Any?>) -> Unit,
  private val onChange: (Map<String, Any?>) -> Unit,
) : GlassesLink.Listener {
  private var scope: CoroutineScope? = null
  private var inputs: Inputs? = null
  @Volatile private var state = "INACTIVE"
  @Volatile private var error: String? = null
  @Volatile private var errorCode: String? = null
  @Volatile private var presses = 0L

  fun snapshot(): Map<String, Any?> = mapOf(
    "state" to state, // INACTIVE | ACTIVATING | ACTIVE | DEACTIVATING
    "errorCode" to errorCode, // e.g. PERMISSION_DENIED = Inputs not enabled for the app
    "error" to error,
    "presses" to presses,
  )

  @Synchronized
  override fun onSessionStarted(session: DeviceSession) {
    if (inputs != null) return
    session.addInputs(InputsConfiguration(setOf(InputSource.CAPTURE_BUTTON), false))
      .onSuccess { attached ->
        inputs = attached
        error = null
        errorCode = null
        val s = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        scope = s
        s.launch {
          attached.events.collect { event ->
            if (event is InputEvent.Capture) {
              presses++
              Log.i(TAG, "capture ${event.pressType} (${event.source})")
              onPress(mapOf("press" to event.pressType.name, "at" to System.currentTimeMillis(), "deviceAt" to event.timestampMs))
            }
          }
        }
        s.launch {
          attached.state.collect {
            state = it.name
            Log.i(TAG, "inputs $it")
            onChange(snapshot())
          }
        }
        s.launch {
          attached.errors.collect { latest ->
            // A StateFlow: its first value can be "no error yet".
            val it = (latest as com.meta.wearable.dat.inputs.types.InputsError?) ?: return@collect
            errorCode = it.name
            error = it.description
            Log.w(TAG, "inputs error ${it.name}: ${it.description}")
            onChange(snapshot())
          }
        }
      }
      .onFailure { e, _ ->
        errorCode = e.name
        error = e.description
        Log.w(TAG, "addInputs failed ${e.name}: ${e.description}")
        onChange(snapshot())
      }
  }

  @Synchronized
  override fun onSessionStopped() {
    // The session is gone and Inputs with it; attach again when it is STARTED again.
    scope?.cancel()
    scope = null
    inputs = null
    state = "INACTIVE"
    onChange(snapshot())
  }

  @Synchronized
  fun detach() {
    val had = inputs != null
    onSessionStopped()
    if (had) GlassesLink.started()?.removeInputs()
  }

  private companion object {
    const val TAG = "TapyGlassesInputs"
  }
}
