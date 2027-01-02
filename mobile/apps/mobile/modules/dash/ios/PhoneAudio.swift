import AVFoundation

/**
 * The phone's microphone and speaker as 16-bit mono PCM, for models without a WebRTC audio track.
 * Uses the voice processing of iOS, whose echo canceller keeps the model from hearing itself.
 */
final class PhoneAudio {
  private let rate: Double
  private let heard: (Data) -> Void
  private let failed: () -> Void
  /** Owns the engine, so that calls from JavaScript never overlap. */
  private let queue = DispatchQueue(label: "run.openbot.dash.audio")
  private let engine = AVAudioEngine()
  private let player = AVAudioPlayerNode()
  private let playFormat: AVAudioFormat
  private let micFormat: AVAudioFormat
  private var observers: [NSObjectProtocol] = []
  /** Microphone samples that do not fill a chunk yet. Only the tap uses it. */
  private var gathered = Data()
  private var closed = false

  init?(rate: Int, heard: @escaping (Data) -> Void, failed: @escaping () -> Void) {
    guard
      let play = AVAudioFormat(standardFormatWithSampleRate: Double(rate), channels: 1),
      let mic = AVAudioFormat(
        commonFormat: .pcmFormatInt16, sampleRate: Double(rate), channels: 1, interleaved: true)
    else { return nil }
    self.rate = Double(rate)
    self.heard = heard
    self.failed = failed
    playFormat = play
    micFormat = mic
  }

  func start() {
    queue.async { [self] in
      do {
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(
          .playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker, .allowBluetoothHFP])
        try session.setActive(true)
        try engine.inputNode.setVoiceProcessingEnabled(true)
        engine.attach(player)
        engine.connect(player, to: engine.mainMixerNode, format: playFormat)
        try listen()
        watch(session)
      } catch {
        fail()
      }
    }
  }

  /** Starts the microphone tap and the engine, also again after another audio device took over. */
  private func listen() throws {
    let input = engine.inputNode
    input.removeTap(onBus: 0)
    let format = input.outputFormat(forBus: 0)
    guard format.sampleRate > 0, let converter = AVAudioConverter(from: format, to: micFormat) else {
      throw CocoaError(.featureUnsupported)
    }
    // Voice processing can add channels of its own. The first is the cleaned voice.
    converter.channelMap = [0]
    input.installTap(onBus: 0, bufferSize: 2048, format: format) { [weak self] buffer, _ in
      self?.deliver(buffer, converter)
    }
    engine.prepare()
    try engine.start()
    player.play()
  }

  private func watch(_ session: AVAudioSession) {
    let center = NotificationCenter.default
    observers.append(
      center.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: nil) { [weak self] _ in
        self?.restart()
      })
    observers.append(
      center.addObserver(forName: AVAudioSession.interruptionNotification, object: session, queue: nil) {
        [weak self] note in
        // A phone call took the microphone, and the model must not go on without the owner.
        let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
        if raw == AVAudioSession.InterruptionType.began.rawValue { self?.queue.async { self?.fail() } }
      })
  }

  private func restart() {
    queue.async { [self] in
      if closed || engine.isRunning { return }
      do { try listen() } catch { fail() }
    }
  }

  private func fail() {
    if closed { return }
    failed()
  }

  private func deliver(_ buffer: AVAudioPCMBuffer, _ converter: AVAudioConverter) {
    let capacity = AVAudioFrameCount(Double(buffer.frameLength) * rate / buffer.format.sampleRate) + 1
    guard let out = AVAudioPCMBuffer(pcmFormat: micFormat, frameCapacity: capacity) else { return }
    var fed = false
    var failure: NSError?
    converter.convert(to: out, error: &failure) { _, status in
      if fed {
        status.pointee = .noDataNow
        return nil
      }
      fed = true
      status.pointee = .haveData
      return buffer
    }
    guard failure == nil, out.frameLength > 0, let samples = out.int16ChannelData else { return }
    gathered.append(Data(bytes: samples[0], count: Int(out.frameLength) * 2))
    let chunk = Int(rate) / 25 * 2  // 40 ms
    if gathered.count < chunk { return }
    heard(gathered)
    gathered = Data()
  }

  func play(_ pcm: Data) {
    queue.async { [self] in
      let frames = AVAudioFrameCount(pcm.count / 2)
      guard !closed, engine.isRunning, frames > 0,
        let buffer = AVAudioPCMBuffer(pcmFormat: playFormat, frameCapacity: frames),
        let samples = buffer.floatChannelData
      else { return }
      buffer.frameLength = frames
      pcm.withUnsafeBytes { raw in
        for index in 0..<Int(frames) {
          let sample = Int16(littleEndian: raw.loadUnaligned(fromByteOffset: index * 2, as: Int16.self))
          samples[0][index] = Float(sample) / 32_768
        }
      }
      player.scheduleBuffer(buffer, completionHandler: nil)
      if !player.isPlaying { player.play() }
    }
  }

  /** The owner started talking: drop the rest of the reply at once. */
  func hush() {
    queue.async { [self] in
      if closed || !engine.isRunning { return }
      player.stop()
      player.play()
    }
  }

  func close() {
    queue.async { [self] in
      if closed { return }
      closed = true
      for observer in observers { NotificationCenter.default.removeObserver(observer) }
      observers = []
      engine.inputNode.removeTap(onBus: 0)
      player.stop()
      engine.stop()
      try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
  }
}
