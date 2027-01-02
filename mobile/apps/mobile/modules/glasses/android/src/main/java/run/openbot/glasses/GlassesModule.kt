package run.openbot.glasses

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.PowerManager
import android.provider.AlarmClock
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.util.Base64
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.concurrent.ConcurrentHashMap

/**
 * The Android calls that JavaScript cannot make itself. What Dani does with them is in
 * `src/features/glasses`: this module holds no rules, settings or keys.
 */
class GlassesModule : Module() {
  private var headlessTask: Int? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private var tts: TextToSpeech? = null
  @Volatile private var ttsReady = false
  private var utteranceCount = 0
  private val synthesizing = ConcurrentHashMap<String, Promise>()
  private val phoneAudio = PhoneAudio { bytes ->
    sendEvent("onMic", mapOf("data" to Base64.encodeToString(bytes, Base64.NO_WRAP)))
  }

  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw IllegalStateException("No React context")

  override fun definition() = ModuleDefinition {
    Name("DaniDexGlasses")

    Events("onAction", "onAlert", "onMic")

    OnCreate {
      GlassesService.onAction = { action -> sendEvent("onAction", mapOf("action" to action)) }
      Alarms.onFire = { id, kind, label -> sendEvent("onAlert", mapOf("id" to id, "kind" to kind, "label" to label)) }
    }

    // ---------------- running in the background ----------------

    AsyncFunction("startForeground") { title: String, text: String, endVoice: Boolean, promise: Promise ->
      // Android refuses the service when a permission is missing or the app is not in view.
      // Report that instead of letting it crash the app.
      GlassesService.onStarted = { error ->
        GlassesService.onStarted = null
        if (error == null) {
          keepJsRunning()
          promise.resolve(null)
        } else promise.reject("E_START", error.javaClass.simpleName, error)
      }
      try {
        context.startForegroundService(GlassesService.intent(context, title, text, endVoice))
      } catch (e: Exception) {
        GlassesService.onStarted?.invoke(e)
      }
    }.runOnQueue(Queues.MAIN)

    Function("updateForeground") { title: String, text: String, endVoice: Boolean ->
      GlassesService.update(context, title, text, endVoice)
    }

    Function("stopForeground") { stopForeground() }

    /** Keeps the processor awake while connected, so audio doesn't stall with the screen off. */
    Function("acquireWakeLock") {
      if (wakeLock?.isHeld != true) {
        wakeLock = context.getSystemService(PowerManager::class.java)
          .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Dani:glasses").apply { acquire(8 * 60 * 60 * 1000L) }
      }
    }

    Function("releaseWakeLock") { releaseWakeLock() }

    Function("ignoringBattery") {
      context.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(context.packageName)
    }

    // ---------------- timers and reminders ----------------

    Function("alertsList") { Alarms.list(context) }
    Function("alertsAdd") { kind: String, label: String, at: Double -> Alarms.add(context, kind, label, at.toLong()) }
    Function("alertsRemove") { ids: List<Int> -> Alarms.remove(context, ids) }
    Function("alertsRearm") { Alarms.rearm(context) }

    /** The Clock app takes whole numbers, which JavaScript's intents cannot send. */
    AsyncFunction("setAlarm") { hour: Int, minute: Int, label: String ->
      context.startActivity(Intent(AlarmClock.ACTION_SET_ALARM)
        .putExtra(AlarmClock.EXTRA_HOUR, hour)
        .putExtra(AlarmClock.EXTRA_MINUTES, minute)
        .putExtra(AlarmClock.EXTRA_MESSAGE, label)
        .putExtra(AlarmClock.EXTRA_SKIP_UI, true)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }.runOnQueue(Queues.MAIN)

    // ---------------- the phone's microphone and speaker ----------------

    Function("startMic") { phoneAudio.startMic() }
    Function("stopMic") { phoneAudio.stopMic() }
    Function("play") { data: String -> phoneAudio.play(Base64.decode(data, Base64.NO_WRAP)) }
    Function("stopSpeaker") { phoneAudio.stopSpeaker() }

    // ---------------- the phone's voice ----------------

    Function("ttsStart") { startSpeech() }
    Function("ttsReady") { ttsReady }
    Function("ttsSpeak") { text: String, id: String -> tts?.speak(text, TextToSpeech.QUEUE_ADD, null, id); Unit }

    /** Resolves with the speech as a WAV file in base64, or null when it failed. */
    AsyncFunction("ttsSynthesize") { text: String, promise: Promise ->
      val id = "say${utteranceCount++}"
      synthesizing[id] = promise
      val queued = tts?.synthesizeToFile(text, Bundle(), speechFile(id), id)
      if (queued != TextToSpeech.SUCCESS) synthesized(id, false)
    }

    Function("ttsShutdown") { shutdownSpeech() }

    // ---------------- "Hey Dani" ----------------

    AsyncFunction("wakeOpen") { grammar: String, promise: Promise -> WakeDecoder.open(context, grammar, promise) }
    AsyncFunction("wakeReset") { promise: Promise -> WakeDecoder.reset(promise) }
    AsyncFunction("wakeAccept") { data: String, promise: Promise ->
      WakeDecoder.accept(Base64.decode(data, Base64.NO_WRAP), promise)
    }
    AsyncFunction("wakeClose") { promise: Promise -> WakeDecoder.close(promise) }

    // ---------------- data of earlier app versions ----------------

    Function("readLegacy") { LegacyStore.read(context) }
    Function("clearLegacy") { LegacyStore.clear(context) }

    OnDestroy {
      // The logic dies with JavaScript, so nothing may claim to keep running.
      GlassesService.onAction = null
      GlassesService.onStarted = null
      Alarms.onFire = null
      appContext.reactContext?.let { context.stopService(Intent(it, GlassesService::class.java)) }
      releaseWakeLock()
      phoneAudio.close()
      shutdownSpeech()
      WakeDecoder.close(null)
    }
  }

  /** React Native pauses JavaScript timers while the app is behind another one, unless a headless task runs. */
  private fun keepJsRunning() {
    val react = appContext.reactContext as? ReactContext ?: return
    UiThreadUtil.runOnUiThread {
      val tasks = HeadlessJsTaskContext.getInstance(react)
      if (headlessTask?.let { tasks.isTaskRunning(it) } != true) {
        headlessTask = tasks.startTask(HeadlessJsTaskConfig("DaniDexGlasses", Arguments.createMap(), 0, true))
      }
    }
  }

  private fun stopForeground() {
    context.stopService(Intent(context, GlassesService::class.java))
    val react = appContext.reactContext as? ReactContext ?: return
    UiThreadUtil.runOnUiThread {
      val running = headlessTask
      headlessTask = null
      val tasks = HeadlessJsTaskContext.getInstance(react)
      if (running != null && tasks.isTaskRunning(running)) tasks.finishTask(running)
    }
  }

  private fun releaseWakeLock() {
    wakeLock?.let { if (it.isHeld) it.release() }
    wakeLock = null
  }

  private fun speechFile(id: String) = File(context.cacheDir, "$id.wav")

  private fun startSpeech() {
    if (tts != null) return
    tts = TextToSpeech(context) { ttsReady = it == TextToSpeech.SUCCESS }.apply {
      setOnUtteranceProgressListener(object : UtteranceProgressListener() {
        override fun onStart(id: String) {}
        @Deprecated("old API")
        override fun onError(id: String) = synthesized(id, false)
        override fun onDone(id: String) = synthesized(id, true)
      })
    }
  }

  private fun synthesized(id: String, done: Boolean) {
    val promise = synthesizing.remove(id) ?: return
    val file = speechFile(id)
    promise.resolve(if (done && file.exists()) Base64.encodeToString(file.readBytes(), Base64.NO_WRAP) else null)
    file.delete()
  }

  private fun shutdownSpeech() {
    tts?.shutdown()
    tts = null
    ttsReady = false
    synthesizing.clear()
  }
}
