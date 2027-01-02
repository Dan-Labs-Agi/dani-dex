package run.openbot.glasses

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import org.json.JSONArray
import org.json.JSONObject

/**
 * Timers and reminders on Android's alarm clock, so they go off on time when the phone is idle or
 * the app is closed. The list is here because the receivers run without JavaScript; which alert to
 * add or cancel is decided in `src/features/glasses`.
 */
internal object Alarms {
  private const val CHANNEL = "dani_alerts"

  /** Set while JavaScript runs, to play alerts on the glasses. */
  @Volatile var onFire: ((Int, String, String) -> Unit)? = null

  private fun prefs(context: Context) = context.getSharedPreferences("dani_alerts", Context.MODE_PRIVATE)

  private fun all(context: Context): List<JSONObject> {
    val saved = JSONArray(prefs(context).getString("alerts", "[]"))
    return (0 until saved.length()).map { saved.getJSONObject(it) }
  }

  private fun save(context: Context, alerts: List<JSONObject>) {
    prefs(context).edit().putString("alerts", JSONArray(alerts).toString()).apply()
  }

  private fun pending(context: Context, id: Int): PendingIntent = PendingIntent.getBroadcast(
    context, id, Intent(context, AlertReceiver::class.java).putExtra("id", id),
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

  @Synchronized fun list(context: Context): String = JSONArray(all(context)).toString()

  @Synchronized fun add(context: Context, kind: String, label: String, at: Long): String {
    val id = prefs(context).getInt("nextId", 1)
    prefs(context).edit().putInt("nextId", id + 1).apply()
    val alert = JSONObject().put("id", id).put("kind", kind).put("label", label).put("at", at)
    save(context, all(context) + alert)
    val alarms = context.getSystemService(AlarmManager::class.java)
    if (alarms.canScheduleExactAlarms()) {
      alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending(context, id))
    } else {
      alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending(context, id))   // may be a little late
    }
    return alert.toString()
  }

  @Synchronized fun remove(context: Context, ids: List<Int>) {
    val alarms = context.getSystemService(AlarmManager::class.java)
    ids.forEach { alarms.cancel(pending(context, it)) }
    save(context, all(context).filter { it.getInt("id") !in ids })
  }

  /** Called when an alert fires: removes it and returns it. */
  @Synchronized private fun take(context: Context, id: Int): JSONObject? {
    val alerts = all(context)
    val alert = alerts.firstOrNull { it.getInt("id") == id } ?: return null
    save(context, alerts.filter { it.getInt("id") != id })
    return alert
  }

  /** Re-arms everything (after a reboot or app update); fires anything already overdue. */
  @Synchronized fun rearm(context: Context) {
    val now = System.currentTimeMillis()
    val alarms = context.getSystemService(AlarmManager::class.java)
    for (alert in all(context)) {
      val id = alert.getInt("id")
      val at = alert.getLong("at")
      if (at <= now) context.sendBroadcast(Intent(context, AlertReceiver::class.java).putExtra("id", id))
      else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending(context, id))
    }
  }

  fun fire(context: Context, id: Int) {
    val alert = take(context, id) ?: return
    val kind = alert.getString("kind")
    val label = alert.getString("label")
    val text = if (kind == "timer") "Your ${label.ifBlank { "" }} timer is done.".replace("  ", " ")
      else "Reminder: $label"
    val manager = context.getSystemService(NotificationManager::class.java)
    if (manager.getNotificationChannel(CHANNEL) == null) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL, "Timers and reminders",
        NotificationManager.IMPORTANCE_HIGH).apply { description = "Dani's timers and reminders" })
    }
    val tap = PendingIntent.getActivity(context, 0, launchIntent(context) ?: Intent(), PendingIntent.FLAG_IMMUTABLE)
    val notification = Notification.Builder(context, CHANNEL)
      .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
      .setContentTitle(if (kind == "timer") "Timer done" else "Reminder")
      .setContentText(text)
      .setContentIntent(tap)
      .setAutoCancel(true)
      .setCategory(Notification.CATEGORY_ALARM)
      .build()
    runCatching { manager.notify(id, notification) }
    onFire?.invoke(id, kind, label)
  }
}

/** After the phone restarts, put waiting timers and reminders back on Android's alarm clock. */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == Intent.ACTION_BOOT_COMPLETED) Alarms.rearm(context)
  }
}

/** Wakes up when a timer or reminder is due (only this app's own alarms can trigger it). */
class AlertReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) = Alarms.fire(context, intent.getIntExtra("id", -1))
}
