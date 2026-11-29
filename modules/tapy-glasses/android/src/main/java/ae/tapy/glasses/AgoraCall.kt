package ae.tapy.glasses

import android.content.Context
import android.util.Log
import io.agora.base.JavaI420Buffer
import io.agora.base.VideoFrame
import io.agora.rtc2.ChannelMediaOptions
import io.agora.rtc2.Constants
import io.agora.rtc2.DataStreamConfig
import io.agora.rtc2.IRtcEngineEventHandler
import io.agora.rtc2.RtcEngine
import io.agora.rtc2.RtcEngineConfig
import io.agora.rtc2.video.VideoCanvas
import io.agora.rtc2.video.VideoEncoderConfiguration
import java.nio.ByteBuffer
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit

// Glasses video call through Agora (test). One call at a time.
//  - Blind user ("glasses" role): publishes the Meta glasses camera (pushed frame by frame from
//    GlassesCamera) and the microphone; hears the family. Does not receive video.
//  - Family member ("viewer" role): publishes only the microphone, receives the glasses video and
//    shows it in AgoraVideoView.
// Camera covered (capture light covered, or the glasses stopped sending video): the wearer's side
// stops sending video by itself and the call carries on with sound; video comes back by itself.
// The family side sees "camera off" (remoteVideoOff) whenever the glasses video is muted.
// The App ID and token come from our server per call; nothing about the call is stored.
internal object AgoraCall {
  private const val TAG = "TapyCall"

  private var engine: RtcEngine? = null
  private var trackId = -1
  private var onChange: ((Map<String, Any?>) -> Unit)? = null

  @Volatile var state = "idle" // idle | joining | waiting | connected | reconnecting | ended | failed
    private set
  @Volatile private var role = "viewer"
  @Volatile private var error: String? = null
  @Volatile private var muted = false
  @Volatile private var speaker = true
  @Volatile private var videoMuted = false
  @Volatile private var framesSent = 0L
  @Volatile private var pushFailures = 0L
  // Few, clear pictures instead of video (25 Nov, client request): the glasses phone sends one
  // picture every SEND_INTERVAL_MS (2 a second). Less work for the phone, Bluetooth and network.
  private const val SEND_INTERVAL_MS = 500L
  @Volatile private var lastPushAt = 0L
  @Volatile private var cameraBlocked = false // wearer side: camera covered / no video from the glasses
  @Volatile private var remoteVideoOff = false // family side: the glasses stopped sending video
  private val cover = CameraCoverDetector()
  private var ticker: ScheduledExecutorService? = null
  private val remoteUids = linkedSetOf<Int>()
  @Volatile private var remoteVideoUid: Int? = null
  // Family side: the glasses video is actually decoding (frames arrive), not just "joined".
  @Volatile private var remoteVideoLive = false
  private val views = mutableSetOf<AgoraVideoView>()
  private val events = ArrayDeque<String>()
  // Small in-call messages between the two phones (Agora data stream, no server involved), e.g. the
  // wearer's side telling the family "video:waiting" (waiting for the capture-button hold).
  @Volatile private var dataStream = -1
  @Volatile private var remoteSignal: String? = null
  @Volatile private var leaving = false

  private fun log(message: String) {
    Log.i(TAG, message)
    val line = "${java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.US).format(java.util.Date())} $message"
    synchronized(events) {
      events.addLast(line)
      while (events.size > 30) events.removeFirst()
    }
  }

  private fun connName(state: Int) = when (state) {
    Constants.CONNECTION_STATE_DISCONNECTED -> "DISCONNECTED"
    Constants.CONNECTION_STATE_CONNECTING -> "CONNECTING"
    Constants.CONNECTION_STATE_CONNECTED -> "CONNECTED"
    Constants.CONNECTION_STATE_RECONNECTING -> "RECONNECTING"
    Constants.CONNECTION_STATE_FAILED -> "FAILED"
    else -> "STATE_$state"
  }

  // Agora CONNECTION_CHANGED_* reasons that matter for diagnosis.
  private fun reasonName(reason: Int) = when (reason) {
    Constants.CONNECTION_CHANGED_CONNECTING -> "connecting"
    Constants.CONNECTION_CHANGED_JOIN_SUCCESS -> "join success"
    Constants.CONNECTION_CHANGED_INTERRUPTED -> "network interrupted"
    Constants.CONNECTION_CHANGED_BANNED_BY_SERVER -> "banned by server"
    Constants.CONNECTION_CHANGED_JOIN_FAILED -> "join failed (no answer from Agora for 20 min)"
    Constants.CONNECTION_CHANGED_LEAVE_CHANNEL -> "left the channel"
    Constants.CONNECTION_CHANGED_INVALID_APP_ID -> "invalid App ID"
    Constants.CONNECTION_CHANGED_INVALID_CHANNEL_NAME -> "invalid channel name"
    Constants.CONNECTION_CHANGED_INVALID_TOKEN -> "invalid token"
    Constants.CONNECTION_CHANGED_TOKEN_EXPIRED -> "token expired"
    Constants.CONNECTION_CHANGED_REJECTED_BY_SERVER -> "rejected by server"
    Constants.CONNECTION_CHANGED_SETTING_PROXY_SERVER -> "proxy"
    Constants.CONNECTION_CHANGED_RENEW_TOKEN -> "token renewed"
    Constants.CONNECTION_CHANGED_CLIENT_IP_ADDRESS_CHANGED -> "phone network changed"
    Constants.CONNECTION_CHANGED_KEEP_ALIVE_TIMEOUT -> "keep-alive timeout"
    else -> "reason $reason"
  }

  val publishingGlasses get() = role == "glasses" && engine != null && trackId >= 0

  fun snapshot(): Map<String, Any?> = mapOf(
    "state" to state,
    "role" to role,
    "error" to error,
    "muted" to muted,
    "speaker" to speaker,
    "videoMuted" to videoMuted,
    "remoteCount" to synchronized(remoteUids) { remoteUids.size },
    "remoteVideoUid" to remoteVideoUid,
    "remoteVideoLive" to remoteVideoLive,
    "framesSent" to framesSent,
    "cameraBlocked" to cameraBlocked,
    "remoteVideoOff" to remoteVideoOff,
    "events" to synchronized(events) { events.toList() },
    "remoteSignal" to remoteSignal,
  )

  private fun emit() {
    onChange?.invoke(snapshot())
  }

  private val handler = object : IRtcEngineEventHandler() {
    override fun onJoinChannelSuccess(channel: String?, uid: Int, elapsed: Int) {
      log("joined as $role (uid $uid) in ${elapsed} ms")
      state = if (synchronized(remoteUids) { remoteUids.isEmpty() }) "waiting" else "connected"
      emit()
    }

    override fun onUserJoined(uid: Int, elapsed: Int) {
      log("other side joined (uid $uid)")
      // Family side: set up the video view for the glasses NOW. Agora 4.x only reports the first
      // video frame once it has been rendered, which needs a view: waiting for that event first
      // meant the video never appeared (root cause of "Waiting for the glasses video…", 25 Nov).
      if (role == "viewer" && remoteVideoUid == null) {
        remoteVideoUid = uid
        attachViews()
      }
      synchronized(remoteUids) { remoteUids.add(uid) }
      state = "connected"
      emit()
    }

    override fun onUserOffline(uid: Int, reason: Int) {
      // QUIT = hung up; DROPPED = lost the connection (may come back).
      log("other side left (uid $uid): " + when (reason) {
        Constants.USER_OFFLINE_QUIT -> "hung up"
        Constants.USER_OFFLINE_DROPPED -> "connection dropped"
        else -> "reason $reason"
      })
      val empty = synchronized(remoteUids) {
        remoteUids.remove(uid)
        remoteUids.isEmpty()
      }
      if (remoteVideoUid == uid) {
        remoteVideoUid = null
        remoteVideoLive = false
        attachViews()
      }
      if (empty && state == "connected") state = "waiting"
      emit()
    }

    override fun onFirstRemoteVideoDecoded(uid: Int, width: Int, height: Int, elapsed: Int) {
      log("first glasses video decoded ${width}x$height after ${elapsed} ms")
      if (remoteVideoUid != uid) {
        remoteVideoUid = uid
        attachViews()
      }
      remoteVideoLive = true
      emit()
    }

    override fun onFirstRemoteVideoFrame(uid: Int, width: Int, height: Int, elapsed: Int) {
      remoteVideoLive = true
      log("first glasses video frame ${width}x$height after ${elapsed} ms")
      remoteVideoUid = uid
      attachViews()
      emit()
    }

    // Family side: the glasses muted / unmuted their video (covered camera, or the wearer paused it).
    override fun onRemoteVideoStateChanged(uid: Int, state: Int, reason: Int, elapsed: Int) {
      if (role == "viewer") {
        if ((state == Constants.REMOTE_VIDEO_STATE_STARTING || state == Constants.REMOTE_VIDEO_STATE_DECODING) && remoteVideoUid != uid) {
          remoteVideoUid = uid
          attachViews()
        }
        val live = state == Constants.REMOTE_VIDEO_STATE_DECODING
        if (live != remoteVideoLive) {
          remoteVideoLive = live
          log("glasses video ${if (live) "playing" else "stopped"} (state $state, reason $reason)")
          emit()
        }
      }
      val off = when {
        reason == Constants.REMOTE_VIDEO_STATE_REASON_REMOTE_MUTED -> true
        reason == Constants.REMOTE_VIDEO_STATE_REASON_REMOTE_UNMUTED -> false
        state == Constants.REMOTE_VIDEO_STATE_DECODING -> false
        else -> return
      }
      if (off != remoteVideoOff) {
        log(if (off) "glasses video off (muted by the glasses side)" else "glasses video back")
        remoteVideoOff = off
        emit()
      }
    }

    override fun onUserMuteVideo(uid: Int, muted: Boolean) {
      if (muted != remoteVideoOff) {
        remoteVideoOff = muted
        emit()
      }
    }

    override fun onConnectionStateChanged(connState: Int, reason: Int) {
      log("connection ${connName(connState)}: ${reasonName(reason)}")
      when (connState) {
        Constants.CONNECTION_STATE_RECONNECTING -> state = "reconnecting"
        Constants.CONNECTION_STATE_CONNECTED ->
          if (state == "reconnecting") state = if (synchronized(remoteUids) { remoteUids.isEmpty() }) "waiting" else "connected"
        Constants.CONNECTION_STATE_FAILED -> {
          state = "failed"
          error = "Connection failed: ${reasonName(reason)}"
        }
        // Dropped by Agora (not by us leaving): treat like failed so the screen rejoins.
        Constants.CONNECTION_STATE_DISCONNECTED -> if (!leaving && state != "ended") {
          state = "failed"
          error = "Disconnected: ${reasonName(reason)}"
        }
      }
      emit()
    }

    override fun onError(err: Int) {
      val description = try { RtcEngine.getErrorDescription(err) } catch (t: Throwable) { null }
      log("error $err${description?.let { ": $it" } ?: ""}")
      error = "Call error $err"
      emit()
    }

    override fun onStreamMessage(uid: Int, streamId: Int, data: ByteArray?) {
      val text = data?.toString(Charsets.UTF_8) ?: return
      if (text == remoteSignal) return
      log("message from the other side: $text")
      remoteSignal = text
      emit()
    }

    // Tokens are issued for the whole call (1 h, the longest a call can last on our server), so
    // this should not happen; logged so it is visible if it does.
    override fun onTokenPrivilegeWillExpire(token: String?) {
      log("token expires in 30 s")
    }

    override fun onLocalVideoStateChanged(source: Constants.VideoSourceType?, state: Int, reason: Int) {
      log("local video state $state (reason $reason)")
    }
  }

  @Synchronized
  fun join(
    context: Context,
    appId: String,
    token: String,
    channel: String,
    uid: Int,
    asGlasses: Boolean,
    listener: (Map<String, Any?>) -> Unit,
  ) {
    leave()
    synchronized(events) { events.clear() }
    log("joining channel as ${if (asGlasses) "glasses" else "viewer"}")
    onChange = listener
    role = if (asGlasses) "glasses" else "viewer"
    error = null
    muted = false
    videoMuted = false
    speaker = !asGlasses // glasses: sound in the glasses (Bluetooth); family: loudspeaker
    framesSent = 0
    lastPushAt = 0L
    cameraBlocked = false
    remoteVideoOff = false
    cover.reset()
    synchronized(remoteUids) { remoteUids.clear() }
    remoteVideoUid = null
    remoteVideoLive = false
    dataStream = -1
    remoteSignal = null
    state = "joining"

    val config = RtcEngineConfig().apply {
      mContext = context.applicationContext
      mAppId = appId
      mEventHandler = handler
    }
    val e = RtcEngine.create(config)
    engine = e
    e.enableVideo()
    e.setDefaultAudioRoutetoSpeakerphone(speaker)

    val options = ChannelMediaOptions().apply {
      channelProfile = Constants.CHANNEL_PROFILE_COMMUNICATION
      clientRoleType = Constants.CLIENT_ROLE_BROADCASTER
      publishMicrophoneTrack = true
      publishCameraTrack = false
      autoSubscribeAudio = true
      autoSubscribeVideo = !asGlasses
    }
    if (asGlasses) {
      e.setVideoEncoderConfiguration(
        VideoEncoderConfiguration(
          VideoEncoderConfiguration.VideoDimensions(360, 640),
          VideoEncoderConfiguration.FRAME_RATE.FRAME_RATE_FPS_7,
          VideoEncoderConfiguration.STANDARD_BITRATE,
          VideoEncoderConfiguration.ORIENTATION_MODE.ORIENTATION_MODE_ADAPTIVE,
        ).apply {
          // ~2 pictures a second (SEND_INTERVAL_MS): keep each one sharp rather than smooth motion.
          degradationPrefer = VideoEncoderConfiguration.DEGRADATION_PREFERENCE.MAINTAIN_QUALITY
          minFrameRate = 1
        },
      )
      trackId = e.createCustomVideoTrack()
      options.publishCustomVideoTrack = true
      options.customVideoTrackId = trackId
      startTicker()
    }
    val result = e.joinChannel(token, channel, uid, options)
    if (result != Constants.ERR_OK) {
      log("joinChannel returned $result")
      error = "Could not join the call ($result)"
      state = "failed"
    }
    emit()
  }

  // Called from GlassesCamera for every decoded glasses frame (I420, tightly packed).
  fun pushI420(raw: ByteArray, width: Int, height: Int) {
    val e = engine ?: return
    if (trackId < 0 || role != "glasses") return
    // Measured on every frame, also while the video is off, so we notice when the camera is back.
    if (synchronized(cover) { cover.onFrame(raw, width, height, System.currentTimeMillis()) }) onCoverChanged()
    if (videoMuted || cameraBlocked) return
    val nowMs = System.currentTimeMillis()
    if (nowMs - lastPushAt < SEND_INTERVAL_MS) return
    lastPushAt = nowMs
    // Bystander privacy: faces are pixelated before the frame leaves the phone.
    val i420 = FaceBlur.apply(raw, width, height)
    val ySize = width * height
    val cw = (width + 1) / 2
    val ch = (height + 1) / 2
    if (i420.size < ySize + 2 * cw * ch) return
    val buffer = JavaI420Buffer.allocate(width, height)
    try {
      copyPlane(i420, 0, width, height, buffer.dataY, buffer.strideY)
      copyPlane(i420, ySize, cw, ch, buffer.dataU, buffer.strideU)
      copyPlane(i420, ySize + cw * ch, cw, ch, buffer.dataV, buffer.strideV)
      val frame = VideoFrame(buffer, 0, e.currentMonotonicTimeInMs * 1_000_000)
      val pushed = e.pushExternalVideoFrameById(frame, trackId)
      if (pushed == Constants.ERR_OK) framesSent++ else if (pushFailures++ % 150 == 0L) log("video frame push failed ($pushed)")
    } catch (t: Throwable) {
      Log.w(TAG, "push failed", t)
    } finally {
      buffer.release()
    }
  }

  private fun copyPlane(src: ByteArray, offset: Int, width: Int, height: Int, dst: ByteBuffer, stride: Int) {
    if (stride == width) {
      dst.position(0)
      dst.put(src, offset, width * height)
      return
    }
    for (row in 0 until height) {
      dst.position(row * stride)
      dst.put(src, offset + row * width, width)
    }
  }

  // Sends a short text to the other phone in the call. Returns false when not in a call.
  fun sendSignal(text: String): Boolean {
    val e = engine ?: return false
    return try {
      if (dataStream < 0) {
        dataStream = e.createDataStream(DataStreamConfig().apply { ordered = true; syncWithAudio = false })
      }
      dataStream >= 0 && e.sendStreamMessage(dataStream, text.toByteArray(Charsets.UTF_8)) == 0
    } catch (t: Throwable) {
      Log.w(TAG, "signal failed", t)
      false
    }
  }

  fun setMuted(value: Boolean) {
    muted = value
    engine?.muteLocalAudioStream(value)
    emit()
  }

  // Pause / resume sending the glasses video (sound continues).
  fun setVideoMuted(value: Boolean) {
    videoMuted = value
    applyVideoSending()
    emit()
  }

  // Video goes out only when the wearer has not paused it AND the camera is not covered.
  private fun applyVideoSending() {
    val off = videoMuted || cameraBlocked
    val e = engine ?: return
    try {
      val muteResult = e.muteLocalVideoStream(off)
      // The glasses video is a CUSTOM track (frames pushed by us): when it comes back on, publish
      // that track again explicitly. Un-muting alone may not resume a custom track (25 Nov: family
      // saw "Waiting for the glasses video…").
      var publishResult = 0
      if (!off && role == "glasses" && trackId >= 0) {
        publishResult = e.updateChannelMediaOptions(ChannelMediaOptions().apply {
          publishCustomVideoTrack = true
          customVideoTrackId = trackId
          publishCameraTrack = false
        })
      }
      log("video ${if (off) "off" else "on"} (mute=$muteResult, publish=$publishResult, sent so far $framesSent frames)")
    } catch (t: Throwable) {
      Log.w(TAG, "video on/off failed", t)
    }
  }

  private fun onCoverChanged() {
    val blocked = synchronized(cover) { cover.blocked }
    if (blocked == cameraBlocked) return
    cameraBlocked = blocked
    log(if (blocked) "glasses camera covered / no video: video stopped" else "glasses camera back: video on")
    applyVideoSending()
    emit()
  }

  // About once a second: notices when the glasses stop sending frames altogether.
  private fun startTicker() {
    stopTicker()
    ticker = Executors.newSingleThreadScheduledExecutor().also {
      it.scheduleWithFixedDelay({
        try {
          if (engine != null && synchronized(cover) { cover.onTick(System.currentTimeMillis()) }) onCoverChanged()
        } catch (t: Throwable) {
          Log.w(TAG, "cover check failed", t)
        }
      }, 1, 1, TimeUnit.SECONDS)
    }
  }

  private fun stopTicker() {
    ticker?.shutdownNow()
    ticker = null
  }

  fun setSpeaker(value: Boolean) {
    speaker = value
    engine?.setEnableSpeakerphone(value)
    emit()
  }

  @Synchronized
  fun leave() {
    stopTicker()
    val e = engine ?: return
    leaving = true
    log("leaving (sent $framesSent video frames)")
    try {
      if (trackId >= 0) e.destroyCustomVideoTrack(trackId)
      e.leaveChannel()
    } catch (t: Throwable) {
      Log.w(TAG, "leave failed", t)
    }
    engine = null
    trackId = -1
    dataStream = -1
    cameraBlocked = false
    remoteVideoOff = false
    remoteVideoUid = null
    remoteVideoLive = false
    synchronized(remoteUids) { remoteUids.clear() }
    state = "ended"
    emit()
    // Blocks briefly; always called from a module background thread.
    RtcEngine.destroy()
    leaving = false
  }

  // --- Remote video views (family side) ---

  fun register(view: AgoraVideoView) {
    synchronized(views) { views.add(view) }
    view.post { view.attach(engine, remoteVideoUid) }
  }

  fun unregister(view: AgoraVideoView) {
    synchronized(views) { views.remove(view) }
  }

  private fun attachViews() {
    val e = engine
    val uid = remoteVideoUid
    synchronized(views) { views.toList() }.forEach { v -> v.post { v.attach(e, uid) } }
  }

  internal fun setupRemote(canvas: VideoCanvas) {
    engine?.setupRemoteVideo(canvas)
  }
}
