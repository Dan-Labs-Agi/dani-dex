import AVFoundation

/** The voice of the phone: spoken aloud, or rendered to a WAV file for the glasses. */
final class PhoneSpeech {
  private let speaker = AVSpeechSynthesizer()
  /** One synthesizer per rendering, kept until it finishes. Main thread only. */
  private var renderings: [UUID: (AVSpeechSynthesizer, (Data?) -> Void)] = [:]

  func speak(_ text: String) {
    DispatchQueue.main.async { self.speaker.speak(AVSpeechUtterance(string: text)) }
  }

  func synthesize(_ text: String, done: @escaping (Data?) -> Void) {
    DispatchQueue.main.async {
      let id = UUID()
      let synthesizer = AVSpeechSynthesizer()
      self.renderings[id] = (synthesizer, done)
      var samples = Data()
      var rate = 0.0
      var failed = false
      synthesizer.write(AVSpeechUtterance(string: text)) { buffer in
        guard let chunk = buffer as? AVAudioPCMBuffer else { return }
        // An empty buffer ends the speech.
        if chunk.frameLength == 0 {
          let wav = failed || samples.isEmpty ? nil : PhoneSpeech.wav(samples, rate: Int(rate))
          DispatchQueue.main.async { self.finish(id, wav) }
          return
        }
        rate = chunk.format.sampleRate
        if let converted = PhoneSpeech.pcm16(chunk) {
          samples.append(converted)
        } else {
          failed = true
        }
      }
    }
  }

  private func finish(_ id: UUID, _ wav: Data?) {
    renderings.removeValue(forKey: id)?.1(wav)
  }

  func shutdown() {
    DispatchQueue.main.async {
      self.speaker.stopSpeaking(at: .immediate)
      for id in Array(self.renderings.keys) {
        self.renderings[id]?.0.stopSpeaking(at: .immediate)
        self.finish(id, nil)
      }
    }
  }

  private static func pcm16(_ buffer: AVAudioPCMBuffer) -> Data? {
    guard
      let format = AVAudioFormat(
        commonFormat: .pcmFormatInt16, sampleRate: buffer.format.sampleRate, channels: 1,
        interleaved: true),
      let converter = AVAudioConverter(from: buffer.format, to: format),
      let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: buffer.frameLength),
      (try? converter.convert(to: out, from: buffer)) != nil,
      let samples = out.int16ChannelData
    else { return nil }
    return Data(bytes: samples[0], count: Int(out.frameLength) * 2)
  }

  private static func wav(_ samples: Data, rate: Int) -> Data {
    var data = Data()
    func text(_ value: String) { data.append(contentsOf: value.utf8) }
    func number<T: FixedWidthInteger>(_ value: T) {
      withUnsafeBytes(of: value.littleEndian) { data.append(contentsOf: $0) }
    }
    text("RIFF")
    number(UInt32(36 + samples.count))
    text("WAVEfmt ")
    number(UInt32(16))
    number(UInt16(1))
    number(UInt16(1))
    number(UInt32(rate))
    number(UInt32(rate * 2))
    number(UInt16(2))
    number(UInt16(16))
    text("data")
    number(UInt32(samples.count))
    data.append(samples)
    return data
  }
}
