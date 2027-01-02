package run.openbot.glasses

import android.content.Context
import expo.modules.kotlin.Promise
import org.vosk.LibVosk
import org.vosk.LogLevel
import org.vosk.Model
import org.vosk.Recognizer
import org.vosk.android.StorageService
import java.util.concurrent.Executors

/** The offline Vosk recognizer. One thread owns every native handle, including during shutdown. */
internal object WakeDecoder {
  private val worker = Executors.newSingleThreadExecutor { Thread(it, "Hey Dani") }
  private var model: Model? = null
  private var recognizer: Recognizer? = null
  private var grammar = ""

  private fun run(promise: Promise?, work: () -> Any?) {
    worker.execute {
      try {
        val result = work()
        promise?.resolve(result)
      } catch (e: LinkageError) {
        promise?.reject("E_WAKE", e.javaClass.simpleName, e)
      } catch (e: Exception) {
        promise?.reject("E_WAKE", e.javaClass.simpleName, e)
      }
    }
  }

  fun open(context: Context, words: String, promise: Promise) = run(promise) {
    release()
    grammar = words
    LibVosk.setLogLevel(LogLevel.WARNINGS)
    val opened = Model(StorageService.sync(context.applicationContext, "wake-en-us-0.15", "dani-wake"))
    model = opened
    // Cold inference can outlast the audio queue: prime the model with 500 ms of silence,
    // then discard all decoder state before going live.
    Recognizer(opened, 16_000f, grammar).use { it.acceptWaveForm(ShortArray(8_000), 8_000) }
    null
  }

  /** A new recognizer also discards Vosk's buffered features and speaker adaptation. */
  fun reset(promise: Promise) = run(promise) {
    recognizer?.close()
    recognizer = Recognizer(checkNotNull(model), 16_000f, grammar).apply {
      setEndpointerMode(Recognizer.EndpointerMode.SHORT)
      setWords(true)
    }
    null
  }

  fun accept(pcm: ByteArray, promise: Promise) = run(promise) {
    val decoder = checkNotNull(recognizer)
    if (decoder.acceptWaveForm(pcm, pcm.size)) decoder.result else null
  }

  fun close(promise: Promise?) = run(promise) {
    release()
    null
  }

  private fun release() {
    recognizer?.close()
    recognizer = null
    model?.close()
    model = null
  }
}
