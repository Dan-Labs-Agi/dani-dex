package com.dash.control

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import com.dash.R

/** Keeps the microphone and the process alive while another app is in front. */
class DashSessionService : Service() {
    override fun onBind(intent: Intent?) = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == "stop") {
            DashPhone.active?.end(null)
            stopSelf()
            return START_NOT_STICKY
        }
        val manager = getSystemService(NotificationManager::class.java)!!
        manager.createNotificationChannel(NotificationChannel("dash", getString(R.string.dash_name), NotificationManager.IMPORTANCE_LOW))
        val stop = PendingIntent.getService(this, 0, Intent(this, javaClass).setAction("stop"), PendingIntent.FLAG_IMMUTABLE)
        val note = Notification.Builder(this, "dash").setSmallIcon(R.drawable.dash_notification_cursor)
            .setContentTitle(getString(R.string.dash_session_active)).setContentText(getString(R.string.dash_session_stop))
            .setContentIntent(stop).setOngoing(true).build()
        try {
            // Android only allows the projection type once the owner has agreed to share the screen.
            val projection = if (intent?.getBooleanExtra("projection", false) == true)
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION else 0
            // A typed task can start while the app is behind another one, where Android refuses the microphone.
            val kind = if (intent?.getBooleanExtra("voice", true) != false) ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                else ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            startForeground(41, note, kind or projection)
        } catch (_: Exception) {
            DashPhone.active?.end("Android didn't allow Dash to keep running")
            stopSelf()
        }
        return START_NOT_STICKY
    }
}
