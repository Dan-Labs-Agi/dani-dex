package run.openbot.glasses

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder

/**
 * The shell of the foreground service that keeps the app alive while the glasses are in use. It only
 * shows the notice and passes its buttons on: the work is done in JavaScript.
 */
class GlassesService : Service() {

  companion object {
    private const val CHANNEL = "dani_running"
    private const val NOTIFICATION_ID = 7
    private const val ACTION_STOP = "run.openbot.glasses.STOP"
    private const val ACTION_END_VOICE = "run.openbot.glasses.END_VOICE"
    private const val TITLE = "title"
    private const val TEXT = "text"
    private const val END_VOICE = "endVoice"

    /** Called once the service is in the foreground, or with why Android refused it. */
    @Volatile var onStarted: ((Exception?) -> Unit)? = null
    /** "stop" or "endVoice", from the notice. */
    @Volatile var onAction: ((String) -> Unit)? = null
    @Volatile private var foreground = false

    fun intent(context: Context, title: String, text: String, endVoice: Boolean): Intent =
      Intent(context, GlassesService::class.java).putExtra(TITLE, title).putExtra(TEXT, text).putExtra(END_VOICE, endVoice)

    fun update(context: Context, title: String, text: String, endVoice: Boolean) {
      if (!foreground) return
      context.getSystemService(NotificationManager::class.java)
        .notify(NOTIFICATION_ID, notification(context, title, text, endVoice))
    }

    private fun button(context: Context, code: Int, action: String) = PendingIntent.getService(
      context, code, Intent(context, GlassesService::class.java).setAction(action), PendingIntent.FLAG_IMMUTABLE)

    private fun notification(context: Context, title: String, text: String, endVoice: Boolean): Notification {
      context.getSystemService(NotificationManager::class.java).createNotificationChannel(
        NotificationChannel(CHANNEL, "Dani running", NotificationManager.IMPORTANCE_LOW).apply {
          description = "Shown while Dani is connected to your glasses"
        })
      val open = PendingIntent.getActivity(context, 0, launchIntent(context) ?: Intent(), PendingIntent.FLAG_IMMUTABLE)
      val note = Notification.Builder(context, CHANNEL)
        .setSmallIcon(android.R.drawable.stat_sys_headset)
        .setContentTitle(title)
        .setContentText(text)
        .setStyle(Notification.BigTextStyle().bigText(text))
        .setContentIntent(open)
        .setOngoing(true)
        .setOnlyAlertOnce(true)
      if (endVoice) {
        note.addAction(Notification.Action.Builder(null, "End voice", button(context, 2, ACTION_END_VOICE)).build())
      }
      return note.addAction(Notification.Action.Builder(null, "Stop", button(context, 1, ACTION_STOP)).build()).build()
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (val action = intent?.action) {
      ACTION_STOP, ACTION_END_VOICE -> {
        val listener = onAction
        if (listener == null) stopSelf() else listener(if (action == ACTION_STOP) "stop" else "endVoice")
      }
      else -> try {
        val note = notification(this, intent?.getStringExtra(TITLE).orEmpty(), intent?.getStringExtra(TEXT).orEmpty(),
          intent?.getBooleanExtra(END_VOICE, false) == true)
        startForeground(NOTIFICATION_ID, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
        foreground = true
        onStarted?.invoke(null)
      } catch (e: Exception) {
        onStarted?.invoke(e)
        stopSelf()
      }
    }
    // JavaScript connects again when the app returns; the service alone could do nothing.
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    foreground = false
    super.onDestroy()
  }
}

/** The intent that opens dani-dex: the notifications of the glasses use it for their tap action. */
fun launchIntent(context: Context): Intent? = context.packageManager.getLaunchIntentForPackage(context.packageName)
