package com.dash.chat

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import com.dash.R

/** Keep Android from freezing the loopback listener while the browser or authenticator is in front. */
class SignInService : Service() {
    override fun onBind(intent: Intent?) = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val channel = NotificationChannel("sign_in", getString(R.string.dash_sign_in_channel), NotificationManager.IMPORTANCE_LOW)
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        val notification = Notification.Builder(this, channel.id)
            .setSmallIcon(R.drawable.dash_notification_cursor)
            .setContentTitle(getString(R.string.dash_signing_in))
            .setOngoing(true)
            .build()
        startForeground(42, notification)
        return START_NOT_STICKY
    }

    override fun onTimeout(startId: Int) { stopSelf(startId) }
    override fun onTimeout(startId: Int, fgsType: Int) { stopSelf(startId) }
}
