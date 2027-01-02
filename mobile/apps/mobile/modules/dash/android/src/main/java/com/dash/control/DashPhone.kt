package com.dash.control

import android.accessibilityservice.AccessibilityService
import android.media.AudioManager
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.PointF
import android.graphics.Rect
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.view.Display
import android.view.WindowManager
import android.view.accessibility.AccessibilityNodeInfo
import android.view.inputmethod.EditorInfo
import com.dash.agent.Element
import com.dash.agent.ScreenReader
import com.dash.refreshStartButtons
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import kotlin.coroutines.resume
import kotlin.math.roundToInt

/**
 * The phone's side of one session: it reads and touches the screen. What to do, and whether it is
 * safe, is decided in TypeScript from what is read here. Ported from Dash's DashForeground.
 * The routing of actions and ChatGPT's commands to these calls is in TypeScript.
 */
internal class DashPhone(private val ax: DashWindows, private val ended: (String?) -> Unit) {
    companion object {
        var active: DashPhone? = null
            private set
        private const val SESSION_MS = 600_000L
        private const val HOLD_MS = 10_000L
        private const val ANNOUNCEMENT_MS = 6_500L
        private const val MAX_JPEG = 48_000
        private const val LONG_SIDE = 1024
        private const val SCALE = 1000
    }

    private val main = Handler(Looper.getMainLooper())
    private val screen = Rect(ax.getSystemService(WindowManager::class.java)!!.maximumWindowMetrics.bounds)
    private val controls = DashOverlays(ax, ANNOUNCEMENT_MS)
    private val gesture = DashGesture(ax, screen, controls, HOLD_MS)
    private var target: DashWindows.Target? = null
    private var serial = 0L
    private var last: ScreenReader.Seen? = null

    /** Changes whenever another window, keyboard or field comes up; -1 while Dash may not act. */
    @Volatile var generation = -1L
        private set

    init {
        active = this
        ax.dismissEndAlert()
        main.postDelayed({ end("Max session length hit", timedOut = true) }, SESSION_MS)
        observe()
        refreshStartButtons(ax)
    }

    fun connected(voice: Boolean) = controls.connected(voice)

    val width get() = screen.width()
    val height get() = screen.height()

    /** Set while a model watches the screen as video. */
    var onInterrupt: (() -> Unit)? = null
    var onResize: ((Int, Int) -> Unit)? = null
    private var pictureWidth = 0
    private var pictureHeight = 0

    /** A video picture left the phone. False when it shows a screen that may no longer be acted on. */
    fun frame(epoch: Long, w: Int, h: Int): Boolean {
        if (active !== this || epoch != generation || epoch < 0) return false
        // The encoder can still have a picture from the previous orientation queued.
        if ((w > h) != (screen.width() > screen.height())) return false
        if (pictureWidth != 0 && (pictureWidth != w || pictureHeight != h)) {
            end("Video resolution changed")
            return false
        }
        pictureWidth = w
        pictureHeight = h
        return true
    }

    /**
     * True when Dash may act now. With a [window], the command answers a video picture, so that
     * picture must still be what is on screen. Commands check and act in one main-thread turn.
     */
    fun ready(window: Long?): Boolean {
        if (active !== this) return false
        observe()
        return target != null && (window == null || (window == generation && pictureWidth != 0))
    }

    /** A click or drag. With a [window] the coordinates are picture pixels, without one 0..1000. */
    fun gesture(method: String, params: JSONObject, window: Long?, done: (Boolean) -> Unit) {
        if (!ready(window)) return done(false)
        val width = if (window == null) SCALE else pictureWidth
        val height = if (window == null) SCALE else pictureHeight
        gesture.apply(method, params, width, height, done)
    }

    fun cancelGesture(id: Long) = gesture.cancel(id)

    /** Types [text], or presses the key in [params], in the focused editor. */
    fun edit(params: JSONObject, text: String?, window: Long?): Boolean {
        if (!ready(window)) return false
        return DashEditor.apply(ax, target!!, params, text)
    }

    /** What the focused field's Enter key does: "search", "go" or null. */
    fun imeAction(): String? {
        if (!ready(null)) return null
        return when (ax.inputMethod?.currentInputEditorInfo?.let { it.imeOptions and EditorInfo.IME_MASK_ACTION }) {
            EditorInfo.IME_ACTION_SEARCH -> "search"
            EditorInfo.IME_ACTION_GO -> "go"
            else -> null
        }
    }

    /** One of Android's own buttons. With [check], only while Dash may act on what is in front. */
    fun global(name: String, check: Boolean, window: Long?): Boolean {
        if (check && !ready(window)) return false
        val action = when (name) {
            "home" -> AccessibilityService.GLOBAL_ACTION_HOME
            "back" -> AccessibilityService.GLOBAL_ACTION_BACK
            "lock" -> AccessibilityService.GLOBAL_ACTION_LOCK_SCREEN
            "recents" -> AccessibilityService.GLOBAL_ACTION_RECENTS
            "notifications" -> AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS
            "quickSettings" -> AccessibilityService.GLOBAL_ACTION_QUICK_SETTINGS
            "allApps" -> return allApps()
            else -> return false
        }
        return ax.performGlobalAction(action)
    }

    private fun allApps(): Boolean {
        val home = ax.packageManager.resolveActivity(
            Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), 0)
        val pkg = home?.activityInfo?.packageName ?: return false
        ax.startActivity(Intent(Intent.ACTION_ALL_APPS).setPackage(pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        return true
    }

    fun volume(up: Boolean) {
        ax.getSystemService(AudioManager::class.java).adjustStreamVolume(AudioManager.STREAM_MUSIC,
            if (up) AudioManager.ADJUST_RAISE else AudioManager.ADJUST_LOWER, AudioManager.FLAG_SHOW_UI)
    }

    /** ChatGPT's drawing on the screen, in picture pixels. */
    fun draw(params: JSONObject, window: Long): Boolean =
        ready(window) && controls.draw(params, pictureWidth, pictureHeight)

    fun dismissGreeting() = controls.dismissGreeting()

    fun observe() {
        if (active !== this) return
        val bounds = ax.getSystemService(WindowManager::class.java)!!.maximumWindowMetrics.bounds
        val resized = bounds != screen
        val next = runCatching { ax.target() }.getOrNull()
        if (!resized && target == next) return
        // The gesture mapper shares this Rect, so it is changed in place.
        if (resized) {
            screen.set(bounds)
            pictureWidth = 0
            pictureHeight = 0
            onResize?.invoke(bounds.width(), bounds.height())
        }
        controls.targetChanged(next != null)
        target = next
        interruptInput()
    }

    fun interruptInput() {
        generation = if (target == null) -1L else ++serial
        gesture.cancel()
        onInterrupt?.invoke()
    }

    fun locked() = ScreenReader.locked(ax)
    fun hasField() = target?.let { it.editor != null || it.input != null } == true
    fun app() = target?.app

    /** Reads the screen. [fresh] drops cached nodes, for right after a press. */
    suspend fun look(fresh: Boolean): ScreenReader.Seen {
        if (fresh) ax.clearCache()
        val seen = withContext(Dispatchers.Default) { ScreenReader.look(ax, Rect(screen)) }
        last = seen
        return seen
    }

    suspend fun touchedAt(x: Int, y: Int) = withContext(Dispatchers.Default) { ScreenReader.touchedAt(ax, Rect(screen), x, y) }

    /** The screen as a JPEG small enough for one data channel message, or null when Android refuses it. */
    suspend fun screenshot(): String? {
        val shot: Bitmap = suspendCancellableCoroutine { done ->
            ax.takeScreenshot(Display.DEFAULT_DISPLAY, ax.mainExecutor, object : AccessibilityService.TakeScreenshotCallback {
                override fun onSuccess(result: AccessibilityService.ScreenshotResult) {
                    val buffer = result.hardwareBuffer
                    val bitmap = Bitmap.wrapHardwareBuffer(buffer, result.colorSpace)?.copy(Bitmap.Config.ARGB_8888, false)
                    buffer.close()
                    done.resume(bitmap)
                }
                override fun onFailure(errorCode: Int) = done.resume(null)
            })
        } ?: return null
        return withContext(Dispatchers.Default) {
            val scale = minOf(1f, LONG_SIDE.toFloat() / maxOf(shot.width, shot.height))
            val small = Bitmap.createScaledBitmap(shot, (shot.width * scale).roundToInt(), (shot.height * scale).roundToInt(), true)
            val out = ByteArrayOutputStream()
            var quality = 70
            do {
                out.reset()
                small.compress(Bitmap.CompressFormat.JPEG, quality, out)
                quality -= 15
            } while (out.size() > MAX_JPEG && quality > 0)
            if (out.size() > MAX_JPEG) null else Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
        }
    }

    fun announce(text: String) = controls.announce(text)

    /** Shows a plan's cursors and waits until they have arrived. */
    suspend fun point(cursors: List<Pair<String, Pair<Int, Int>>>) {
        delay(controls.crew(cursors.map { (name, at) ->
            name to PointF(screen.left + at.first * screen.width() / 1000f, screen.top + at.second * screen.height() / 1000f)
        }))
    }

    /** Presses the element at [index] of the last reading, without a finger on the screen. */
    suspend fun press(cursor: String, index: Int): Boolean {
        if (target == null) return false
        val node: AccessibilityNodeInfo = last?.let { seen -> seen.elements.getOrNull(index)?.let(seen::node) } ?: return false
        controls.crewPress(cursor)
        return withContext(Dispatchers.Default) { node.performAction(AccessibilityNodeInfo.ACTION_CLICK) }
    }

    fun leaveCursors() = controls.crewLeave()

    fun apps(): List<Pair<String, String>> {
        val icons = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val manager = ax.packageManager
        return manager.queryIntentActivities(icons, 0).filter { it.activityInfo.packageName != ax.packageName }
            .map { it.loadLabel(manager).toString() to it.activityInfo.packageName }
    }

    fun open(pkg: String): Boolean {
        val intent = ax.packageManager.getLaunchIntentForPackage(pkg) ?: return false
        controls.crewLeave()
        return runCatching {
            ax.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED))
        }.isSuccess
    }

    fun end(reason: String?, timedOut: Boolean = false) {
        if (active !== this) return
        active = null
        ax.clearBinding()
        generation = -1
        main.removeCallbacksAndMessages(null)
        gesture.cancel()
        val pill = timedOut && reason != null && runCatching { controls.showEndPill(reason) }.getOrDefault(false)
        if (!pill) controls.close()
        refreshStartButtons(ax)
        ended(reason)
    }
}

internal fun Element.fields() = mapOf(
    "label" to label, "left" to left, "top" to top, "right" to right, "bottom" to bottom,
    "place" to place.name.lowercase(), "on" to on, "clickable" to clickable,
)
