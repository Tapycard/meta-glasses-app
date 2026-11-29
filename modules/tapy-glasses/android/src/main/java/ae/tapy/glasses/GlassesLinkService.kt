package ae.tapy.glasses

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

// Keeps the glasses connected while Tapy is in the background or its screen is closed:
// an Android foreground service (type connectedDevice) with a quiet ongoing notification
// "Connected to your glasses". Swiping Tapy away keeps it; Force stop / a reboot ends it.
//
// While the JS app is alive, src/glasses/linkManager.ts drives the link. When JS is gone, this
// service keeps it up with the same backoff as linkMachine.ts (1 s, 2 s, 4 s … 30 s).
class GlassesLinkService : Service() {
  private var scope: CoroutineScope? = null
  private var lastText: String? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_DISCONNECT) {
      // "Disconnect" on the notification: stop staying connected until Tapy is opened again.
      running = false
      GlassesLink.close()
      stopSelf()
      return START_NOT_STICKY
    }
    if (!canRun(this)) {
      stopSelf()
      return START_NOT_STICKY
    }
    ensureChannel()
    val notification = buildNotification(textFor(GlassesLink.snapshot()))
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        // + microphone (when allowed): a family call answered in the background must still hear the
        // wearer; Android silences the mic of background apps otherwise.
        var types = ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R &&
          ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        ) {
          types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        }
        startForeground(NOTIFICATION_ID, notification, types)
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }
    } catch (e: Exception) {
      // Android refuses (e.g. Nearby devices not allowed, or started from the background).
      Log.w(TAG, "startForeground refused", e)
      stopSelf()
      return START_NOT_STICKY
    }
    running = true
    if (scope == null) scope = CoroutineScope(SupervisorJob() + Dispatchers.Default).also { keepAlive(it) }
    return START_STICKY
  }

  // Native backoff loop, the same policy as linkMachine.ts nextStep (heartbeat 5 s).
  private fun keepAlive(s: CoroutineScope) {
    s.launch {
      var attempt = 0
      var nextAt = 0L
      while (true) {
        val snap = GlassesLink.snapshot()
        val session = snap["session"] as String?
        val registered = snap["registered"] == true
        val now = System.currentTimeMillis()
        if (!registered) {
          attempt = 0
        } else if (session == "STARTED" || session == "PAUSED") {
          attempt = 0
          nextAt = 0
        } else if (session == "STOPPED" && now >= nextAt) {
          attempt++
          GlassesLink.open()
          nextAt = now + backoffMs(attempt + 1)
        }
        updateNotification(textFor(GlassesLink.snapshot()))
        delay(if (nextAt > now) minOf(HEARTBEAT_MS, maxOf(250L, nextAt - now)) else HEARTBEAT_MS)
      }
    }
  }

  private fun backoffMs(attempt: Int): Long {
    if (attempt <= 1) return 0
    return BACKOFF_MS[minOf(attempt - 2, BACKOFF_MS.size - 1)]
  }

  private fun textFor(snap: Map<String, Any?>): String =
    when (snap["session"]) {
      "STARTED" -> "Connected to your glasses"
      "PAUSED" -> "Glasses paused. Tap the glasses to resume."
      "IDLE", "STARTING" -> "Connecting to your glasses…"
      else -> if (snap["device"] == "DISCONNECTED") "Glasses not nearby. Waiting for them…" else "Reconnecting to your glasses…"
    }

  private fun updateNotification(text: String) {
    if (text == lastText) return
    lastText = text
    try {
      getSystemService(NotificationManager::class.java)?.notify(NOTIFICATION_ID, buildNotification(text))
    } catch (e: SecurityException) {
      // No notification permission: the service still runs.
    }
  }

  private fun buildNotification(text: String): Notification {
    lastText = text
    val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    val disconnect = PendingIntent.getService(
      this,
      1,
      Intent(this, GlassesLinkService::class.java).setAction(ACTION_DISCONNECT),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(applicationInfo.icon)
      .setContentTitle("Tapy Aman")
      .setContentText(text)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setContentIntent(open)
      .addAction(0, "Disconnect", disconnect)
      .build()
  }

  private fun ensureChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = getSystemService(NotificationManager::class.java) ?: return
    if (nm.getNotificationChannel(CHANNEL_ID) != null) return
    nm.createNotificationChannel(
      NotificationChannel(CHANNEL_ID, "Glasses connection", NotificationManager.IMPORTANCE_LOW).apply {
        description = "Shows while Tapy keeps your Meta glasses connected."
        setShowBadge(false)
      },
    )
  }

  override fun onDestroy() {
    scope?.cancel()
    scope = null
    running = false
    super.onDestroy()
  }

  companion object {
    private const val TAG = "TapyGlassesLinkSvc"
    private const val CHANNEL_ID = "tapy_glasses_link"
    private const val NOTIFICATION_ID = 4711
    private const val ACTION_DISCONNECT = "ae.tapy.glasses.DISCONNECT"
    private const val HEARTBEAT_MS = 5_000L
    private val BACKOFF_MS = longArrayOf(1_000, 2_000, 4_000, 8_000, 16_000, 30_000)

    @Volatile var running = false
      private set

    // connectedDevice services need Nearby devices (BLUETOOTH_CONNECT) on Android 12+.
    fun canRun(context: Context): Boolean =
      TapyGlassesInitializer.initialized &&
        (Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
          ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED)

    fun start(context: Context): Boolean {
      if (!canRun(context)) return false
      return try {
        ContextCompat.startForegroundService(context, Intent(context, GlassesLinkService::class.java))
        true
      } catch (e: Exception) {
        Log.w(TAG, "could not start", e)
        false
      }
    }

    fun stop(context: Context) {
      running = false
      context.stopService(Intent(context, GlassesLinkService::class.java))
    }
  }
}
