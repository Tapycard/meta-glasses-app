package ae.tapy.glasses

import com.meta.wearable.dat.core.Wearables
import com.meta.wearable.dat.core.types.Permission
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private const val STATE_EVENT = "onStateChange"
private const val CAMERA_EVENT = "onCameraChange"
private const val CALL_EVENT = "onCallChange"
private const val LINK_EVENT = "onLinkChange"
private const val CAPTURE_EVENT = "onCapturePress"
private const val INPUTS_EVENT = "onInputsChange"

class TapyGlassesModule : Module() {
  private val observer = GlassesStateObserver { sendEvent(STATE_EVENT, it) }
  private val glassesCamera = GlassesCamera { sendEvent(CAMERA_EVENT, it) }
  // Capture button: attached to the glasses session whenever it is open (camera on or off).
  private val glassesInputs = GlassesInputs({ sendEvent(CAPTURE_EVENT, it) }, { sendEvent(INPUTS_EVENT, it) })
  private lateinit var permissionLauncher: AppContextActivityResultLauncher<Permission, String>

  private fun requireReady() {
    if (!TapyGlassesInitializer.initialized) {
      throw CodedException("ERR_GLASSES_NOT_INITIALIZED", TapyGlassesInitializer.error ?: "DAT is not initialized", null)
    }
  }

  private fun currentActivity() =
    appContext.currentActivity ?: throw CodedException("ERR_NO_ACTIVITY", "No foreground activity", null)

  override fun definition() = ModuleDefinition {
    Name("TapyGlasses")

    Events(STATE_EVENT, CAMERA_EVENT, CALL_EVENT, LINK_EVENT, CAPTURE_EVENT, INPUTS_EVENT)

    RegisterActivityContracts {
      permissionLauncher = registerForActivityResult(GlassesCameraPermissionContract())
    }

    OnCreate {
      GlassesLink.onChange = { sendEvent(LINK_EVENT, it) }
      GlassesLink.addListener(glassesInputs)
    }

    OnStartObserving { observer.start() }

    OnStopObserving { observer.stop() }

    OnDestroy {
      observer.stop()
      glassesCamera.stop()
      GlassesLink.onChange = null
      GlassesLink.removeListener(glassesInputs)
      glassesInputs.detach()
      // Tapy closed: the glasses stay connected only while the keep-connected service runs.
      if (!GlassesLinkService.running) GlassesLink.close()
      GlassesDetector.disable()
      AgoraCall.leave()
    }

    // --- Glasses link (the DAT session, open whether the camera is on or off) ---
    // Policy (when to open / close, backoff) lives in src/glasses/linkMachine.ts.

    Function("getLinkState") { GlassesLink.snapshot() }

    AsyncFunction("linkOpen") { GlassesLink.open() }

    AsyncFunction("linkClose") { GlassesLink.close() }

    // Stay connected in the background (foreground service + "Connected to your glasses" notification).
    AsyncFunction("linkKeepAlive") { on: Boolean ->
      val context = appContext.reactContext?.applicationContext ?: return@AsyncFunction false
      if (on) GlassesLinkService.start(context) else { GlassesLinkService.stop(context); false }
    }

    Function("isLinkKeptAlive") { GlassesLinkService.running }

    // Capture button (Inputs) status: state ACTIVE = presses arrive; errorCode PERMISSION_DENIED =
    // Inputs not enabled for Tapy in the Wearables Developer Center.
    Function("getInputsState") { glassesInputs.snapshot() }

    // Push-to-talk on the glasses: Android uses a Bluetooth headset's MICROPHONE only in
    // "communication" mode (SCO). On: route mic (and speech) through the glasses for the listening
    // moment. Off: back to normal (media audio over Bluetooth). Returns the input route used.
    // Never called during an Agora call (Agora manages audio itself).
    AsyncFunction("useGlassesMic") { on: Boolean ->
      val context = appContext.reactContext?.applicationContext ?: return@AsyncFunction "phone"
      val am = context.getSystemService(android.content.Context.AUDIO_SERVICE) as android.media.AudioManager
      if (!on) {
        try {
          if (android.os.Build.VERSION.SDK_INT >= 31) am.clearCommunicationDevice() else {
            @Suppress("DEPRECATION") am.stopBluetoothSco()
            @Suppress("DEPRECATION") am.isBluetoothScoOn = false
          }
          am.mode = android.media.AudioManager.MODE_NORMAL
        } catch (e: Exception) {
          android.util.Log.w("TapyGlassesMic", "release failed", e)
        }
        return@AsyncFunction "phone"
      }
      try {
        if (android.os.Build.VERSION.SDK_INT >= 31) {
          val types = setOf(android.media.AudioDeviceInfo.TYPE_BLUETOOTH_SCO, android.media.AudioDeviceInfo.TYPE_BLE_HEADSET)
          val device = am.availableCommunicationDevices.firstOrNull { it.type in types }
            ?: return@AsyncFunction "phone"
          am.mode = android.media.AudioManager.MODE_IN_COMMUNICATION
          val ok = am.setCommunicationDevice(device)
          android.util.Log.i("TapyGlassesMic", "glasses mic ${if (ok) "on" else "refused"}: ${device.productName}")
          if (ok) "bluetooth" else "phone"
        } else {
          am.mode = android.media.AudioManager.MODE_IN_COMMUNICATION
          @Suppress("DEPRECATION") am.startBluetoothSco()
          @Suppress("DEPRECATION") am.isBluetoothScoOn = true
          "bluetooth"
        }
      } catch (e: Exception) {
        android.util.Log.w("TapyGlassesMic", "glasses mic failed", e)
        "phone"
      }
    }

    // Where speech will play right now: Bluetooth (the glasses when they are the phone's audio
    // device), a wired headset, or the phone speaker. Android routes media audio to a connected
    // Bluetooth A2DP device by itself; this only reports it (shown on screen, used for logs).
    Function("getAudioOutput") {
      val context = appContext.reactContext?.applicationContext
      val am = context?.getSystemService(android.content.Context.AUDIO_SERVICE) as? android.media.AudioManager
      val outputs = am?.getDevices(android.media.AudioManager.GET_DEVICES_OUTPUTS) ?: emptyArray()
      val bluetoothTypes = mutableSetOf(
        android.media.AudioDeviceInfo.TYPE_BLUETOOTH_A2DP,
        android.media.AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
      )
      if (android.os.Build.VERSION.SDK_INT >= 31) {
        bluetoothTypes += android.media.AudioDeviceInfo.TYPE_BLE_HEADSET
        bluetoothTypes += android.media.AudioDeviceInfo.TYPE_BLE_SPEAKER
      }
      val wiredTypes = setOf(
        android.media.AudioDeviceInfo.TYPE_WIRED_HEADSET,
        android.media.AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
        android.media.AudioDeviceInfo.TYPE_USB_HEADSET,
      )
      val bt = outputs.firstOrNull { it.type in bluetoothTypes }
      val wired = outputs.firstOrNull { it.type in wiredTypes }
      when {
        bt != null -> mapOf("route" to "bluetooth", "name" to bt.productName?.toString())
        wired != null -> mapOf("route" to "wired", "name" to wired.productName?.toString())
        else -> mapOf("route" to "phone", "name" to null)
      }
    }

    // --- Glasses camera (Aman Awareness on the glasses) ---

    AsyncFunction("checkCameraPermission") Coroutine { ->
      requireReady()
      var status = "denied"
      Wearables.checkPermissionStatus(Permission.CAMERA)
        .onSuccess { status = statusName(it) }
        .onFailure { e, _ -> throw CodedException("ERR_GLASSES_PERMISSION", e.description, null) }
      status
    }

    // Opens Meta AI, where the user allows Tapy to use the glasses camera.
    AsyncFunction("requestCameraPermission") Coroutine { ->
      requireReady()
      try {
        permissionLauncher.launch(Permission.CAMERA)
      } catch (e: android.content.ActivityNotFoundException) {
        throw CodedException("ERR_NO_META_AI", "Meta AI app not found. Install Meta AI, connect your glasses, then try again.", e)
      }
    }

    Function("getCameraState") { glassesCamera.snapshot() }

    // frameRate: 2, 7, 15, 24 or 30 (DAT accepts only these).
    AsyncFunction("startCamera") { frameRate: Int ->
      requireReady()
      glassesCamera.start(if (frameRate in listOf(2, 7, 15, 24, 30)) frameRate else 7)
    }

    AsyncFunction("stopCamera") { glassesCamera.stop() }

    // Newest glasses frame as base64 JPEG, or null when no fresh frame is available.
    // Runs off Expo's shared queue (one thread for all modules), so JPEG encoding never waits
    // behind a detection or a translation, and never holds them up.
    AsyncFunction("getLatestFrame") Coroutine { quality: Int, maxAgeMs: Int ->
      withContext(Dispatchers.Default) { glassesCamera.latestJpeg(quality, maxAgeMs.toLong()) }
    }

    // Sharper still photo from the glasses (faces pixelated) for describe / questions:
    // {jpegBase64, width, height, ms} or {error}. The camera must already be streaming.
    AsyncFunction("capturePhoto") Coroutine { maxSide: Int, quality: Int ->
      withContext(Dispatchers.Default) { glassesCamera.photoJpeg(maxSide, quality) }
    }

    // --- Glasses video call (Agora) ---

    // asGlasses = true: publish the glasses camera + mic (blind user). false: watch + talk (family).
    AsyncFunction("callJoin") { appId: String, token: String, channel: String, uid: Int, asGlasses: Boolean ->
      val context = appContext.reactContext?.applicationContext
        ?: throw CodedException("ERR_NO_CONTEXT", "No app context", null)
      try {
        AgoraCall.join(context, appId, token, channel, uid, asGlasses) { sendEvent(CALL_EVENT, it) }
      } catch (e: Exception) {
        throw CodedException("ERR_CALL_JOIN", e.message ?: "Could not start the call", e)
      }
      AgoraCall.snapshot()
    }

    AsyncFunction("callLeave") { AgoraCall.leave() }

    AsyncFunction("callSetMuted") { value: Boolean -> AgoraCall.setMuted(value) }

    AsyncFunction("callSetVideoMuted") { value: Boolean -> AgoraCall.setVideoMuted(value) }

    AsyncFunction("callSetSpeaker") { value: Boolean -> AgoraCall.setSpeaker(value) }

    // Short in-call message to the other phone (e.g. "video:waiting").
    AsyncFunction("callSendSignal") { text: String -> AgoraCall.sendSignal(text) }

    Function("getCallState") { AgoraCall.snapshot() + mapOf("facesBlurred" to FaceBlur.facesBlurred) }

    // --- Fast on-device object detection on glasses frames ---

    AsyncFunction("enableDetector") Coroutine { ->
      val context = appContext.reactContext?.applicationContext
        ?: throw CodedException("ERR_NO_CONTEXT", "No app context", null)
      withContext(Dispatchers.IO) { GlassesDetector.enable(context) }
    }

    Function("disableDetector") { GlassesDetector.disable() }

    Function("getDetections") { GlassesDetector.latest() }

    // Phone camera mode: check one JPEG photo on the phone (background thread).
    AsyncFunction("detectJpeg") Coroutine { jpegBase64: String, capturedAt: Double ->
      withContext(Dispatchers.Default) { GlassesDetector.detectJpeg(jpegBase64, capturedAt.toLong()) }
    }

    // --- English -> Arabic for scene captions (on-device ML Kit) ---

    // Downloads the Arabic model once (~30 MB). Resolves true when ready.
    AsyncFunction("prepareArabic") Coroutine { ->
      try {
        withContext(Dispatchers.IO) { ArabicTranslator.prepare() }
      } catch (e: Exception) {
        throw CodedException("ERR_TRANSLATE_MODEL", e.message ?: "Arabic model not available", e)
      }
    }

    AsyncFunction("translateToArabic") Coroutine { text: String ->
      try {
        withContext(Dispatchers.IO) { ArabicTranslator.translate(text.take(300)) }
      } catch (e: Exception) {
        throw CodedException("ERR_TRANSLATE", e.message ?: "Translation failed", e)
      }
    }

    View(AgoraVideoView::class) {}

    Function("getState") { observer.snapshot() }

    // Opens Meta AI, where the user approves Tapy. The result arrives as a state change.
    AsyncFunction("startRegistration") {
      requireReady()
      observer.clearRegistrationError()
      Wearables.startRegistration(currentActivity())
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("startUnregistration") {
      requireReady()
      observer.clearRegistrationError()
      Wearables.startUnregistration(currentActivity())
    }.runOnQueue(Queues.MAIN)

    Function("isMockAvailable") { GlassesMock.AVAILABLE }
    Function("isMockActive") { GlassesMock.isActive() }

    // Debug builds only: drives simulated glasses (see src/debug/.../GlassesMock.kt).
    AsyncFunction("mock") { action: String, value: Int? ->
      val error = GlassesMock.run(appContext.reactContext!!.applicationContext, action, value)
      if (error != null) throw CodedException("ERR_GLASSES_MOCK", error, null)
      // Enabling/disabling swaps DAT's registration and connectivity stack; re-subscribe.
      if (action == "enable" || action == "disable") {
        observer.stop()
        observer.start()
      }
      sendEvent(STATE_EVENT, observer.snapshot())
    }.runOnQueue(Queues.MAIN)
  }
}
