package ae.tapy.glasses

import com.meta.wearable.dat.core.Wearables
import com.meta.wearable.dat.core.types.DeviceIdentifier
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

// Watches registration and per-device metadata, and reports a full snapshot on every change.
// Raw SDK enum names are passed through; src/glasses/ interprets them in TypeScript.
internal class GlassesStateObserver(private val onChange: (Map<String, Any?>) -> Unit) {
  private var scope: CoroutineScope? = null
  private val deviceJobs = mutableMapOf<DeviceIdentifier, Job>()

  @Volatile
  private var lastRegistrationError: String? = null

  @Synchronized
  fun start() {
    if (scope != null || !TapyGlassesInitializer.initialized) return
    val s = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    scope = s
    s.launch { Wearables.registrationState.collect { onChange(snapshot()) } }
    s.launch {
      Wearables.registrationErrorStream.collect {
        lastRegistrationError = it.description
        onChange(snapshot())
      }
    }
    s.launch { Wearables.devices.collect { ids -> watchDevices(s, ids) } }
  }

  @Synchronized
  fun stop() {
    scope?.cancel()
    scope = null
    deviceJobs.clear()
  }

  fun clearRegistrationError() {
    lastRegistrationError = null
  }

  @Synchronized
  private fun watchDevices(s: CoroutineScope, ids: Set<DeviceIdentifier>) {
    (deviceJobs.keys - ids).forEach { deviceJobs.remove(it)?.cancel() }
    for (id in ids) {
      if (id in deviceJobs) continue
      val flow = Wearables.devicesMetadata[id] ?: continue
      deviceJobs[id] = s.launch { flow.collect { onChange(snapshot()) } }
    }
    onChange(snapshot())
  }

  fun snapshot(): Map<String, Any?> {
    val initialized = TapyGlassesInitializer.initialized
    if (!initialized) {
      return mapOf(
        "initialized" to false,
        "devMode" to false,
        "error" to TapyGlassesInitializer.error,
        "registration" to "UNAVAILABLE",
        "registrationError" to null,
        "devices" to emptyList<Map<String, Any?>>(),
      )
    }
    val devices = Wearables.devices.value.mapNotNull { id ->
      val device = Wearables.devicesMetadata[id]?.value ?: return@mapNotNull null
      mapOf(
        "id" to id.identifier,
        "name" to device.name,
        "type" to device.deviceType.name,
        "link" to device.linkState.name,
        "compatibility" to device.compatibility.name,
        "don" to device.donState.name,
        "hinge" to device.hingeState.name,
        "battery" to device.batteryLevel,
        "charging" to device.chargingState.name,
        "thermal" to device.thermalLevel.name,
      )
    }
    return mapOf(
      "initialized" to true,
      "devMode" to Wearables.isDevMode,
      "error" to TapyGlassesInitializer.error,
      "registration" to Wearables.registrationState.value.name,
      "registrationError" to lastRegistrationError,
      "devices" to devices,
    )
  }
}
