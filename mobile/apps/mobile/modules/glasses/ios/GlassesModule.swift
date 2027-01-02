import AVFoundation
import ExpoModulesCore

/**
 * The iOS calls that JavaScript cannot make itself. What Dani does with them is in
 * `src/features/glasses`. Android's foreground service and wake lock have no counterpart here: the
 * `bluetooth-central` background mode wakes the app for the glasses.
 */
public class GlassesModule: Module {
  private lazy var audio = PhoneAudio { [weak self] data in
    self?.sendEvent("onMic", ["data": data.base64EncodedString()])
  }
  private let speech = PhoneSpeech()

  public func definition() -> ModuleDefinition {
    Name("DaniDexGlasses")

    Events("onAlert", "onMic")

    OnCreate {
      Alerts.shared.onFire = { [weak self] alert in
        self?.sendEvent("onAlert", ["id": alert.id, "kind": alert.kind, "label": alert.label])
      }
    }

    OnDestroy {
      Alerts.shared.onFire = nil
      self.audio.close()
      self.speech.shutdown()
      WakeDecoder.shared.close()
    }

    // MARK: timers and reminders

    Function("alertsList") { () -> String in Alerts.shared.list() }
    Function("alertsAdd") { (kind: String, label: String, at: Double) -> String in
      Alerts.shared.add(kind: kind, label: label, at: at)
    }
    Function("alertsRemove") { (ids: [Int]) in Alerts.shared.remove(ids) }
    Function("alertsRearm") { Alerts.shared.rearm() }

    // MARK: alarms

    Function("alarmsAvailable") { () -> Bool in AlarmClock.available }
    AsyncFunction("setAlarm") { (hour: Int, minute: Int, label: String) async throws in
      try await AlarmClock.set(hour: hour, minute: minute, label: label)
    }

    // MARK: the phone's microphone and speaker

    Function("micGranted") { () -> Bool in
      AVAudioSession.sharedInstance().recordPermission == .granted
    }
    AsyncFunction("requestMic") { (promise: Promise) in
      AVAudioSession.sharedInstance().requestRecordPermission { promise.resolve($0) }
    }
    Function("startMic") { () -> Bool in self.audio.startMic() }
    Function("stopMic") { self.audio.stopMic() }
    Function("play") { (data: String) in
      if let pcm = Data(base64Encoded: data) { self.audio.play(pcm) }
    }
    Function("stopSpeaker") { self.audio.stopSpeaker() }

    // MARK: the phone's voice

    Function("ttsSpeak") { (text: String) in self.speech.speak(text) }
    /** Resolves with the speech as a WAV file in base64, or null when it failed. */
    AsyncFunction("ttsSynthesize") { (text: String, promise: Promise) in
      self.speech.synthesize(text) { wav in promise.resolve(wav?.base64EncodedString()) }
    }
    Function("ttsShutdown") { self.speech.shutdown() }

    // MARK: "Hey Dani"

    AsyncFunction("wakeOpen") { (keywords: String, trailingBlanks: Int, promise: Promise) in
      WakeDecoder.shared.open(keywords: keywords, trailingBlanks: trailingBlanks, promise: promise)
    }
    AsyncFunction("wakeReset") { (promise: Promise) in WakeDecoder.shared.reset(promise: promise) }
    /** Resolves with the phrase that just ended, or null. */
    AsyncFunction("wakeAccept") { (data: String, gain: Double, promise: Promise) in
      guard let pcm = Data(base64Encoded: data) else {
        promise.reject("E_WAKE", "The audio is not base64")
        return
      }
      WakeDecoder.shared.accept(pcm, gain: Float(gain), promise: promise)
    }
    AsyncFunction("wakeClose") { (promise: Promise) in WakeDecoder.shared.close(promise: promise) }
  }
}
