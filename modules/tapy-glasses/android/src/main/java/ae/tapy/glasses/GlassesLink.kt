package ae.tapy.glasses

import android.util.Log
import com.meta.wearable.dat.core.Wearables
import com.meta.wearable.dat.core.selectors.AutoDeviceSelector
import com.meta.wearable.dat.core.session.DeviceSession
import com.meta.wearable.dat.core.session.DeviceSessionState
import com.meta.wearable.dat.core.types.RegistrationState
import java.util.concurrent.CopyOnWriteArraySet
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

// The glasses link: ONE DAT device session, owned here and kept open whether the camera is on or
// off. Capabilities (camera now, capture button later) attach to it through Listener.
//
// No retry policy lives here: src/glasses/linkMachine.ts (pure, tested) decides when to open or
// close, driven by src/glasses/linkManager.ts. GlassesCamera also calls open() when it needs the
// glasses, so a call or Awareness never waits for the next heartbeat.
internal object GlassesLink {
  interface Listener {
    fun onSessionStarted(session: DeviceSession)
    fun onSessionStopped()
  }

  private const val TAG = "TapyGlassesLink"
  private val listeners = CopyOnWriteArraySet<Listener>()

  @Volatile var onChange: ((Map<String, Any?>) -> Unit)? = null

  private var session: DeviceSession? = null
  private var sessionScope: CoroutineScope? = null
  @Volatile private var lastErrorCode: String? = null
  @Volatile private var lastError: String? = null
  @Volatile private var opens = 0
  @Volatile private var openedAt = 0L

  fun addListener(l: Listener) {
    listeners.add(l)
    started()?.let { l.onSessionStarted(it) }
  }

  fun removeListener(l: Listener) {
    listeners.remove(l)
  }

  // The session, only when it is STARTED (capabilities can be added).
  fun started(): DeviceSession? = session?.takeIf { it.state.value == DeviceSessionState.STARTED }

  // Opens a session unless one is already open or opening. Returns false when it could not start.
  @Synchronized
  fun open(): Boolean {
    if (!TapyGlassesInitializer.initialized) {
      setError("NOT_INITIALIZED", TapyGlassesInitializer.error ?: "Glasses service did not start.")
      return false
    }
    val current = session
    if (current != null && current.state.value != DeviceSessionState.STOPPED) return true
    closeLocked() // a STOPPED leftover: its listeners were already told
    opens++
    openedAt = System.currentTimeMillis()
    var ok = false
    Wearables.createSession(AutoDeviceSelector())
      .onSuccess { newSession ->
        ok = true
        session = newSession
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        sessionScope = scope
        scope.launch {
          newSession.errors.collect {
            Log.w(TAG, "session error ${it.name}: ${it.description}")
            setError(it.name, it.description)
          }
        }
        scope.launch {
          newSession.state.collect { state ->
            if (newSession !== session) return@collect
            Log.i(TAG, "session $state")
            when (state) {
              DeviceSessionState.STARTED -> {
                lastErrorCode = null
                lastError = null
                listeners.forEach { runCatching { it.onSessionStarted(newSession) } }
              }
              DeviceSessionState.STOPPED -> {
                synchronized(this@GlassesLink) {
                  if (session === newSession) {
                    session = null
                    sessionScope = null
                  }
                }
                listeners.forEach { runCatching { it.onSessionStopped() } }
                emit()
                scope.cancel()
                return@collect
              }
              else -> Unit
            }
            emit()
          }
        }
        // Subscribed first, so no state change is missed.
        newSession.start()
      }
      .onFailure { e, _ ->
        Log.w(TAG, "createSession failed ${e.name}: ${e.description}")
        lastErrorCode = e.name
        lastError = e.description
      }
    emit()
    return ok
  }

  // Listeners are told outside the lock: they take their own lock and call back into open().
  fun close() {
    val closed = synchronized(this) { closeLocked() }
    if (closed) listeners.forEach { runCatching { it.onSessionStopped() } }
    emit()
  }

  private fun closeLocked(): Boolean {
    val old = session ?: return false
    session = null
    val scope = sessionScope
    sessionScope = null
    try {
      old.stop()
    } catch (e: Exception) {
      Log.w(TAG, "stop failed", e)
    }
    scope?.cancel()
    return true
  }

  private fun setError(code: String, description: String) {
    lastErrorCode = code
    lastError = description
    emit()
  }

  private fun emit() {
    onChange?.invoke(snapshot())
  }

  // Read from the SDK every time: a refresh is a real check, not a cached flag.
  fun snapshot(): Map<String, Any?> {
    val initialized = TapyGlassesInitializer.initialized
    var device: String? = null
    var registered = false
    if (initialized) {
      registered = Wearables.registrationState.value == RegistrationState.REGISTERED
      device = Wearables.devices.value.firstNotNullOfOrNull { Wearables.devicesMetadata[it]?.value?.linkState?.name }
    }
    return mapOf(
      "initialized" to initialized,
      "registered" to registered,
      "session" to (session?.state?.value?.name ?: "STOPPED"),
      "device" to device,
      "errorCode" to lastErrorCode,
      "error" to lastError,
      "opens" to opens,
      "openedAt" to openedAt,
    )
  }
}
