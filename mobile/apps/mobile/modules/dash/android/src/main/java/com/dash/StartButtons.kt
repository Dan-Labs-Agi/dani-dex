package com.dash

import android.app.Activity
import android.app.PendingIntent
import android.app.StatusBarManager
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import android.util.Log
import android.view.View
import android.widget.RemoteViews
import com.dash.control.DashPhone

/*
 * The home screen widget and the Quick Settings tile. Both open the app and ask it to start a
 * session; the session itself starts in TypeScript, on the Dash screen.
 */

private const val REQUEST_MS = 15_000L
private var requestedAt = 0L

internal fun hasStartRequest() = requestedAt != 0L && SystemClock.elapsedRealtime() - requestedAt < REQUEST_MS
internal fun takeStartRequest() = hasStartRequest().also { requestedAt = 0L }

/** Not exported, so no other app or web link can make Dash start listening. */
class StartDashActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        requestedAt = SystemClock.elapsedRealtime()
        packageManager.getLaunchIntentForPackage(packageName)?.let { startActivity(it) }
        finish()
    }
}

private fun startIntent(context: Context) = PendingIntent.getActivity(context, 0,
    Intent(context, StartDashActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE)

private fun views(context: Context): RemoteViews {
    val live = DashPhone.active != null
    return RemoteViews(context.packageName, R.layout.dash_start_widget).apply {
        // The launcher can reuse the same view. Hide the whole button and clear its action.
        setViewVisibility(R.id.dash_widget_start, if (live) View.INVISIBLE else View.VISIBLE)
        setContentDescription(R.id.dash_widget_start, if (live) null else context.getString(R.string.dash_widget_name))
        setOnClickPendingIntent(R.id.dash_widget_start, if (live) null else startIntent(context))
    }
}

internal fun refreshStartButtons(context: Context) {
    // The launcher must never prevent a session from starting or stopping.
    runCatching {
        AppWidgetManager.getInstance(context).updateAppWidget(ComponentName(context, StartWidget::class.java), views(context))
        TileService.requestListeningState(context, ComponentName(context, StartTile::class.java))
    }.onFailure { Log.w("Dash", "Could not update the widget or tile", it) }
}

internal fun addWidget(context: Context): Boolean {
    val manager = AppWidgetManager.getInstance(context)
    return manager.isRequestPinAppWidgetSupported &&
        manager.requestPinAppWidget(ComponentName(context, StartWidget::class.java), null, null)
}

/** Android 13 and later can offer to add the tile. [done] gets false when the user has to add it by hand. */
internal fun addTile(context: Context, done: (Boolean) -> Unit) {
    val manager = context.getSystemService(StatusBarManager::class.java)
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || manager == null) return done(false)
    manager.requestAddTileService(ComponentName(context, StartTile::class.java), context.getString(R.string.dash_tile_name),
        Icon.createWithResource(context, R.drawable.dash_notification_cursor), context.mainExecutor) { result ->
        done(result == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ADDED ||
            result == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ALREADY_ADDED)
    }
}

class StartWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        manager.updateAppWidget(ids, views(context))
    }
}

class StartTile : TileService() {
    override fun onStartListening() = show(DashPhone.active != null)

    private fun show(active: Boolean) {
        val tile = qsTile ?: return
        tile.state = if (active) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
        tile.subtitle = getString(if (active) R.string.dash_tile_active else R.string.dash_tile_inactive)
        tile.updateTile()
    }

    override fun onClick() {
        val session = DashPhone.active
        when {
            session != null -> session.end(null)
            // A timeout can end a session just before the user's stop tap arrives.
            qsTile?.state == Tile.STATE_ACTIVE -> show(false)
            isLocked -> unlockAndRun { launch() }
            else -> launch()
        }
    }

    @Suppress("DEPRECATION", "StartActivityAndCollapseDeprecated")
    private fun launch() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) startActivityAndCollapse(startIntent(this))
        else startActivityAndCollapse(Intent(this, StartDashActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}
