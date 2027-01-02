import AVFoundation

/** The phone's microphone and speaker, 16 kHz mono PCM16 in and out. */
final class PhoneAudio {
  private let onPcm: (Data) -> Void
  /** Owns the engine, so that calls from JavaScript never overlap. */
  private let queue = DispatchQueue(label: "run.openbot.glasses.audio")
  private let engine = AVAudioEngine()
  private let player = AVAudioPlayerNode()
  private let playFormat = AVAudioFormat(standardFormatWithSampleRate: 16_000, channels: 1)!
  private let micFormat = AVAudioFormat(
    commonFormat: .pcmFormatInt16, sampleRate: 16_000, channels: 1, interleaved: true)!
  private var attached = false
  private var micRunning = false

  init(onPcm: @escaping (Data) -> Void) {
    self.onPcm = onPcm
  }

  private func prepare() throws {
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(
      .playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker, .allowBluetoothA2DP])
    try session.setActive(true)
    if !attached {
      engine.attach(player)
      engine.connect(player, to: engine.mainMixerNode, format: playFormat)
      attached = true
    }
  }

  func startMic() -> Bool {
    queue.sync {
      if micRunning { return true }
      if AVAudioSession.sharedInstance().recordPermission != .granted { return false }
      do {
        try prepare()
        let input = engine.inputNode
        let inputFormat = input.outputFormat(forBus: 0)
        guard inputFormat.sampleRate > 0,
          let converter = AVAudioConverter(from: inputFormat, to: micFormat)
        else { return false }
        input.installTap(onBus: 0, bufferSize: 2048, format: inputFormat) { [weak self] buffer, _ in
          self?.deliver(buffer, converter)
        }
        if !engine.isRunning { try engine.start() }
        micRunning = true
        return true
      } catch {
        engine.inputNode.removeTap(onBus: 0)
        return false
      }
    }
  }

  private func deliver(_ buffer: AVAudioPCMBuffer, _ converter: AVAudioConverter) {
    let ratio = micFormat.sampleRate / buffer.format.sampleRate
    let capacity = AVAudioFrameCount(Double(buffer.frameLength) * ratio) + 1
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
    onPcm(Data(bytes: samples[0], count: Int(out.frameLength) * 2))
  }

  func stopMic() {
    queue.sync {
      if !micRunning { return }
      micRunning = false
      engine.inputNode.removeTap(onBus: 0)
      rest()
    }
  }

  func play(_ pcm: Data) {
    queue.async { [self] in
      let frames = AVAudioFrameCount(pcm.count / 2)
      guard frames > 0,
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
      do {
        try prepare()
        if !engine.isRunning { try engine.start() }
      } catch {
        return
      }
      player.scheduleBuffer(buffer, completionHandler: nil)
      if !player.isPlaying { player.play() }
    }
  }

  func stopSpeaker() {
    queue.async { [self] in
      if !attached { return }
      player.stop()
      rest()
    }
  }

  /** Gives the audio session back once neither side uses it. */
  private func rest() {
    if micRunning || player.isPlaying { return }
    engine.stop()
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
  }

  func close() {
    stopMic()
    stopSpeaker()
  }
}
