package com.dash

import android.app.Activity
import android.content.Intent
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.provider.Settings
import android.util.Base64
import android.view.WindowManager
import com.dash.agent.ConfirmActivity
import com.dash.agent.vault.VaultKey
import com.dash.chat.ChatPeer
import com.dash.chat.SignInService
import com.dash.control.DashPhone
import com.dash.control.DashSessionService
import com.dash.control.DashWindows
import com.dash.control.PhoneAudio
import com.dash.control.fields
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

private const val SHARE_REQUEST = 7411

/**
 * Android calls for Dash's TypeScript. Anything that can be decided in JavaScript is decided there.
 * A `window` argument names the video picture a ChatGPT command answers, and the call refuses
 * when the screen has moved on.
 */
class DashModule : Module() {
    private var task: Int? = null
    private var signInTask: Int? = null
    private var audio: PhoneAudio? = null
    private var peer: ChatPeer? = null
    private var sharing: CompletableDeferred<Intent?>? = null

    private val context get() = requireNotNull(appContext.reactContext)
    private val phone get() = requireNotNull(DashPhone.active) { "No Dash session" }
    private val supported get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
    private val signInService get() = Intent(context, SignInService::class.java)

    override fun definition() = ModuleDefinition {
        Name("DaniDexDash")
        Events("onEnd", "onAudio", "onAudioFailed", "onChat")

        Function("isSupported") { supported }
        Function("isEnabled") { supported && DashWindows.instance != null }
        Function("openSettings") {
            context.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }

        /** True once after the widget or the tile asked for a session. */
        Function("takeStartRequest") { takeStartRequest() }
        Function("hasStartRequest") { hasStartRequest() }
        Function("addWidget") { addWidget(context) }
        AsyncFunction("addTile") { promise: Promise -> addTile(context) { promise.resolve(it) } }

        /** Keeps the screen out of screenshots and recordings, including Dash's own. */
        AsyncFunction("setScreenSecure") { secure: Boolean ->
            val window = appContext.currentActivity?.window ?: return@AsyncFunction
            if (secure) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
            else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
        }.runOnQueue(Queues.MAIN)

        AsyncFunction("startAudio") { rate: Int ->
            audio?.close()
            audio = PhoneAudio(context, rate,
                heard = { pcm, size -> sendEvent("onAudio", mapOf("data" to Base64.encodeToString(pcm, 0, size, Base64.NO_WRAP))) },
                failed = { sendEvent("onAudioFailed", emptyMap<String, Any>()) }).also { it.start() }
        }
        Function("playAudio") { data: String -> audio?.play(Base64.decode(data, Base64.DEFAULT)) }
        Function("hushAudio") { audio?.hush() }
        Function("stopAudio") {
            audio?.close()
            audio = null
        }

        // A foreground service and a headless task, so the sign-in listener runs behind the browser.
        AsyncFunction("startSignIn") {
            context.startForegroundService(signInService)
            UiThreadUtil.runOnUiThread { signInTask = startTask() }
        }
        AsyncFunction("stopSignIn") {
            context.stopService(signInService)
            UiThreadUtil.runOnUiThread {
                finishTask(signInTask)
                signInTask = null
            }
        }

        Function("legacyChatSession") { LegacyStore.chatSession(context) }
        Function("forgetLegacyChatSession") { LegacyStore.forgetChatSession(context) }
        Function("legacyVault") { LegacyStore.vault(context) }
        Function("forgetLegacyVault") { LegacyStore.forgetVault(context) }

        Function("vaultUnlocked") { VaultKey.unlocked() }
        Function("vaultSeal") { value: String -> VaultKey.seal(value) }
        AsyncFunction("vaultFill") { id: String, blob: String, apps: List<String> ->
            VaultKey.fill(requireNotNull(DashWindows.instance), id, blob, apps)
        }

        // Android asks the owner to share the screen; only then may the service use that type.
        AsyncFunction("chatStart") Coroutine { voice: Boolean ->
            val access = DashWindows.instance
            check(supported && access != null) { "Turn on Dash Controls first" }
            val permission = askToShare() ?: return@Coroutine false
            withContext(Dispatchers.Main) {
                DashPhone.active?.end(null)
                context.startForegroundService(Intent(context, DashSessionService::class.java)
                    .putExtra("projection", true).putExtra("voice", voice))
                val phone = DashPhone(access) { reason -> finished(reason) }
                val next = ChatPeer(context, phone, permission, voice,
                    emit = { type, value -> sendEvent("onChat", mapOf("type" to type, "value" to value)) },
                    ended = { reason ->
                        sendEvent("onChat", mapOf("type" to "end", "value" to reason))
                        phone.end(reason)
                    })
                peer = next
                phone.onInterrupt = { sendEvent("onChat", mapOf("type" to "interrupt", "value" to null)) }
                phone.onResize = next::resize
                keepJsRunning()
                next.start()
            }
            true
        }
        AsyncFunction("chatAnswer") { sdp: String -> peer?.answer(sdp) }
        AsyncFunction("chatSend") { message: String -> peer?.send(message) }
        AsyncFunction("chatActivate") { peer?.activate() }

        OnActivityResult { _, result ->
            if (result.requestCode == SHARE_REQUEST)
                sharing?.complete(if (result.resultCode == Activity.RESULT_OK) result.data else null)
        }

        AsyncFunction("start") { voice: Boolean ->
            val access = DashWindows.instance
            check(supported && access != null) { "Turn on Dash Controls first" }
            DashPhone.active?.end(null)
            context.startForegroundService(Intent(context, DashSessionService::class.java).putExtra("voice", voice))
            DashPhone(access) { reason -> finished(reason) }
            keepJsRunning()
        }.runOnQueue(Queues.MAIN)

        AsyncFunction("stop") { DashPhone.active?.end(null) }.runOnQueue(Queues.MAIN)
        AsyncFunction("connected") { voice: Boolean -> DashPhone.active?.connected(voice) }.runOnQueue(Queues.MAIN)

        /** Changes whenever the screen does. Throws without a session. */
        Function("generation") { phone.generation }
        Function("screenSize") { listOf(phone.width, phone.height) }

        AsyncFunction("state") {
            val active = phone
            active.observe()
            mapOf("window" to active.generation, "locked" to active.locked(), "field" to active.hasField(), "app" to active.app())
        }.runOnQueue(Queues.MAIN)

        AsyncFunction("look") Coroutine { fresh: Boolean ->
            withContext(Dispatchers.Main) {
                val active = phone
                active.observe()
                val window = active.generation
                val seen = active.look(fresh)
                active.observe()
                val info = seen.info
                mapOf(
                    // A window that opened meanwhile gets a number no picture has.
                    "window" to if (active.generation == window) window else -1L,
                    "field" to active.hasField(),
                    "elements" to seen.elements.map { it.fields() },
                    "info" to mapOf("pkg" to info.pkg, "texts" to info.texts, "focusedSecret" to info.focusedSecret,
                        "secretVisible" to info.secretVisible, "locked" to info.locked, "readable" to info.readable),
                )
            }
        }

        AsyncFunction("touchedAt") Coroutine { x: Int, y: Int ->
            withContext(Dispatchers.Main) { phone.touchedAt(x, y)?.let { mapOf("label" to it.label, "place" to it.place.name.lowercase()) } }
        }
        AsyncFunction("screenshot") Coroutine { -> withContext(Dispatchers.Main) { phone.screenshot() } }

        AsyncFunction("ready") { window: Long? -> DashPhone.active?.ready(window) == true }.runOnQueue(Queues.MAIN)
        AsyncFunction("gesture") { method: String, params: String, window: Long?, promise: Promise ->
            val active = DashPhone.active
            if (active == null) promise.resolve(false)
            else active.gesture(method, JSONObject(params), window) { promise.resolve(it) }
        }.runOnQueue(Queues.MAIN)
        AsyncFunction("cancelGesture") { id: Long -> DashPhone.active?.cancelGesture(id) }.runOnQueue(Queues.MAIN)
        AsyncFunction("edit") { params: String, text: String?, window: Long? ->
            DashPhone.active?.edit(JSONObject(params), text, window) == true
        }.runOnQueue(Queues.MAIN)
        AsyncFunction("imeAction") { phone.imeAction() }.runOnQueue(Queues.MAIN)
        AsyncFunction("global") { name: String, check: Boolean, window: Long? ->
            DashPhone.active?.global(name, check, window) == true
        }.runOnQueue(Queues.MAIN)
        AsyncFunction("volume") { up: Boolean -> phone.volume(up) }.runOnQueue(Queues.MAIN)
        AsyncFunction("draw") { params: String, window: Long -> DashPhone.active?.draw(JSONObject(params), window) == true }
            .runOnQueue(Queues.MAIN)
        AsyncFunction("dismissGreeting") { DashPhone.active?.dismissGreeting() }.runOnQueue(Queues.MAIN)
        AsyncFunction("announce") { text: String -> DashPhone.active?.announce(text) == true }.runOnQueue(Queues.MAIN)

        AsyncFunction("point") Coroutine { names: List<String>, xs: List<Int>, ys: List<Int> ->
            withContext(Dispatchers.Main) { phone.point(names.mapIndexed { i, name -> name to (xs[i] to ys[i]) }) }
        }
        AsyncFunction("press") Coroutine { cursor: String, index: Int -> withContext(Dispatchers.Main) { phone.press(cursor, index) } }
        AsyncFunction("leaveCursors") { DashPhone.active?.leaveCursors() }.runOnQueue(Queues.MAIN)
        AsyncFunction("apps") { phone.apps().map { listOf(it.first, it.second) } }
        AsyncFunction("open") { pkg: String -> phone.open(pkg) }.runOnQueue(Queues.MAIN)
        AsyncFunction("confirm") Coroutine { message: String ->
            withContext(Dispatchers.Main) { ConfirmActivity.ask(requireNotNull(DashWindows.instance), message) }
        }

        OnDestroy {
            audio?.close()
            UiThreadUtil.runOnUiThread { DashPhone.active?.end(null) }
        }
    }

    /** React Native pauses JavaScript timers while the app is behind another one, unless a headless task runs. */
    private fun startTask(): Int? {
        val react = appContext.reactContext as? ReactContext ?: return null
        return HeadlessJsTaskContext.getInstance(react)
            .startTask(HeadlessJsTaskConfig("DaniDexDash", Arguments.createMap(), 0, true))
    }

    private fun finishTask(id: Int?) {
        val react = appContext.reactContext as? ReactContext ?: return
        val tasks = HeadlessJsTaskContext.getInstance(react)
        if (id != null && tasks.isTaskRunning(id)) tasks.finishTask(id)
    }

    private fun keepJsRunning() = UiThreadUtil.runOnUiThread { task = startTask() }

    private suspend fun askToShare(): Intent? {
        val activity = requireNotNull(appContext.currentActivity)
        val manager = context.getSystemService(MediaProjectionManager::class.java)
        val answer = CompletableDeferred<Intent?>()
        sharing?.complete(null)
        sharing = answer
        withContext(Dispatchers.Main) { activity.startActivityForResult(manager.createScreenCaptureIntent(), SHARE_REQUEST) }
        return answer.await()
    }

    private fun finished(reason: String?) {
        peer?.close()
        peer = null
        context.stopService(Intent(context, DashSessionService::class.java))
        val running = task
        task = null
        UiThreadUtil.runOnUiThread { finishTask(running) }
        sendEvent("onEnd", mapOf("reason" to reason))
    }
}
