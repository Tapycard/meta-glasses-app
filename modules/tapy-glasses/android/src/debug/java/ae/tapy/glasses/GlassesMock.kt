package ae.tapy.glasses

import android.content.Context
import com.meta.wearable.dat.core.types.ChargingState
import com.meta.wearable.dat.core.types.Permission
import com.meta.wearable.dat.core.types.PermissionStatus
import com.meta.wearable.dat.core.types.ThermalLevel
import com.meta.wearable.dat.mockdevice.MockDeviceKit
import com.meta.wearable.dat.mockdevice.api.GlassesModel
import com.meta.wearable.dat.mockdevice.api.MockDeviceKitConfig
import com.meta.wearable.dat.mockdevice.api.MockGlasses
import com.meta.wearable.dat.mockdevice.api.camera.CameraFacing
import com.meta.wearable.dat.inputs.types.CapturePressType

// Simulated Ray-Ban Meta glasses for the emulator. The release source set has a stub.
internal object GlassesMock {
  const val AVAILABLE = true

  private var glasses: MockGlasses? = null

  // True while simulated glasses are paired (the phone camera stands in for the glasses).
  fun isActive(): Boolean = glasses != null

  // Returns an error message, or null on success.
  fun run(context: Context, action: String, value: Int?): String? {
    val kit = MockDeviceKit.getInstance(context)
    if (action == "enable") {
      // Start unregistered so the real Connect flow is exercised; registration then succeeds without Meta AI.
      // Camera permission pre-granted: there is no Meta AI app to grant it in on an emulator.
      kit.enable(MockDeviceKitConfig(initiallyRegistered = false, initialPermissionsGranted = true))
      return null
    }
    if (!kit.isEnabled) return "Mock Device Kit is not enabled"
    if (action == "disable") {
      glasses = null
      kit.disable()
      return null
    }
    if (action == "pair") {
      if (glasses != null) return null
      var error: String? = null
      kit.pairGlasses(GlassesModel.RAYBAN_META)
        .onSuccess {
          it.powerOn()
          it.unfold()
          it.don()
          it.setBatteryLevel(80)
          glasses = it
          // Emulator: no Meta AI app to grant the glasses camera, so grant it in the mock.
          kit.permissions.set(Permission.CAMERA, PermissionStatus.Granted)
        }
        .onFailure { e, _ -> error = e.description }
      return error
    }
    val g = glasses ?: return "No mock glasses paired"
    when (action) {
      "unpair" -> {
        kit.unpairDevice(g)
        glasses = null
      }
      "don" -> g.don()
      "doff" -> g.doff()
      "fold" -> g.fold()
      "unfold" -> g.unfold()
      "powerOn" -> g.powerOn()
      "powerOff" -> g.powerOff()
      "battery" -> g.setBatteryLevel((value ?: 80).coerceIn(0, 100))
      "charging" -> g.setChargingState(if (value == 1) ChargingState.CHARGING else ChargingState.NOT_CHARGING)
      // The phone's back camera plays the glasses camera (needs the phone CAMERA permission).
      "cameraFeed" -> g.services.camera.setCameraFeed(CameraFacing.BACK)
      // Capture button: 0 = short press, 1 = hold, 2 = double press (needs Inputs attached).
      "capture" -> g.services.input.capture(CapturePressType.entries.getOrElse(value ?: 0) { CapturePressType.SHORT_PRESS })
      "thermal" -> g.setThermalLevel(ThermalLevel.entries.getOrElse(value ?: 0) { ThermalLevel.UNKNOWN })
      else -> return "Unknown mock action: $action"
    }
    return null
  }
}
