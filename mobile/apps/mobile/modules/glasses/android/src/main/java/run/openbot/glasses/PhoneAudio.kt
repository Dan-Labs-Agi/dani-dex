package run.openbot.glasses

import android.annotation.SuppressLint
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.Executors

/** The phone's microphone and speaker, 16 kHz mono PCM16 in and out. */
internal class PhoneAudio(private val onPcm: (ByteArray) -> Unit) {

  private var mic: AudioRecord? = null
  private var micThread: Thread? = null
  @Volatile private var micRunning = false
  @Volatile private var track: AudioTrack? = null
  @Volatile private var generation = 0
  /** A write blocks while the speaker is full, so it has its own thread. */
  private val speaker = Executors.newSingleThreadExecutor()

  @SuppressLint("MissingPermission") // the JavaScript screen requests RECORD_AUDIO with the other permissions
  fun startMic(): Boolean {
    if (micRunning) return true
    val min = AudioRecord.getMinBufferSize(16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
    val rec = try {
      AudioRecord(MediaRecorder.AudioSource.MIC, 16000,
        AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(min, 4096))
    } catch (e: SecurityException) {
      return false
    }
    if (rec.state != AudioRecord.STATE_INITIALIZED) { rec.release(); return false }
    mic = rec
    micRunning = true
    rec.startRecording()
    micThread = Thread {
      val buf = ShortArray(640) // 40 ms chunks, like the glasses frames
      while (micRunning) {
        val n = rec.read(buf, 0, buf.size)
        if (n > 0) {
          val bytes = ByteBuffer.allocate(n * 2).order(ByteOrder.LITTLE_ENDIAN)
          bytes.asShortBuffer().put(buf, 0, n)
          onPcm(bytes.array())
        }
      }
    }.apply { isDaemon = true; start() }
    return true
  }

  fun stopMic() {
    micRunning = false
    runCatching { micThread?.join(300) }
    micThread = null
    runCatching { mic?.stop(); mic?.release() }
    mic = null
  }

  private fun newTrack(): AudioTrack {
    val min = AudioTrack.getMinBufferSize(16000, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)
    return AudioTrack.Builder()
      .setAudioAttributes(AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
      .setAudioFormat(AudioFormat.Builder().setSampleRate(16000)
        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
        .setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
      .setBufferSizeInBytes(maxOf(min, 8192))
      .setTransferMode(AudioTrack.MODE_STREAM)
      .build()
      .apply { play() }
  }

  fun play(pcm: ByteArray) {
    val queued = generation
    speaker.execute {
      if (queued != generation) return@execute
      val out = track ?: newTrack().also { track = it }
      out.write(pcm, 0, pcm.size, AudioTrack.WRITE_BLOCKING)
    }
  }

  fun stopSpeaker() {
    generation++
    // Pausing ends a blocked write; the release waits for the writing thread.
    runCatching { track?.pause(); track?.flush() }
    speaker.execute {
      runCatching { track?.stop(); track?.release() }
      track = null
    }
  }

  fun close() {
    stopMic()
    stopSpeaker()
    speaker.shutdown()
  }
}
