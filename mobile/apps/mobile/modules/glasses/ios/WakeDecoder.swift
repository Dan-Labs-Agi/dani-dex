import ExpoModulesCore
import Foundation
import SherpaOnnxC

/**
 * The offline keyword spotter of sherpa-onnx, for "Hey Dani". The phrases come from JavaScript. One
 * queue owns every native handle, including during shutdown. No audio leaves this class.
 */
final class WakeDecoder {
  /** Shared, so that a JavaScript reload waits for the teardown of the decoder before it. */
  static let shared = WakeDecoder()

  private static let sampleRate: Int32 = 16_000
  /** What `DaniDexGlasses.podspec` puts into the app. */
  private static let files = (
    encoder: "encoder.int8.onnx", decoder: "decoder.onnx", joiner: "joiner.int8.onnx", tokens: "tokens.txt"
  )

  private let queue = DispatchQueue(label: "run.openbot.glasses.wake", qos: .userInitiated)
  private var spotter: OpaquePointer?
  private var stream: OpaquePointer?

  private init() {}

  private func run(_ promise: Promise, _ work: @escaping () throws -> Any?) {
    queue.async {
      do {
        promise.resolve(try work())
      } catch {
        promise.reject("E_WAKE", "\(error)")
      }
    }
  }

  func open(keywords: String, trailingBlanks: Int, promise: Promise) {
    run(promise) { [self] in
      release()
      let opened = try WakeDecoder.load(keywords: keywords, trailingBlanks: trailingBlanks)
      spotter = opened
      // Cold inference can outlast the audio queue: prime the model with a second of silence, enough
      // for two passes of the encoder, in a stream of its own that is then discarded.
      guard let warmup = SherpaOnnxCreateKeywordStream(opened) else { throw WakeError.streamFailed }
      defer { SherpaOnnxDestroyOnlineStream(warmup) }
      _ = WakeDecoder.decode([Float](repeating: 0, count: Int(WakeDecoder.sampleRate)), opened, warmup)
      return nil
    }
  }

  /** A new stream also discards the buffered features and the state of the encoder. */
  func reset(promise: Promise) {
    run(promise) { [self] in
      guard let spotter else { throw WakeError.closed }
      closeStream()
      guard let next = SherpaOnnxCreateKeywordStream(spotter) else { throw WakeError.streamFailed }
      stream = next
      return nil
    }
  }

  /**
   * Takes 16 kHz mono PCM16. Resolves with the phrase that just ended, or null: its `name`, and the
   * `seconds` from its first sound to its last.
   */
  func accept(_ pcm: Data, gain: Float, promise: Promise) {
    run(promise) { [self] in
      guard let spotter, let stream else { throw WakeError.closed }
      let scale: Float = gain / 32_768
      var samples = [Float](repeating: 0, count: pcm.count / 2)
      pcm.withUnsafeBytes { raw in
        for index in samples.indices {
          let sample = Int16(littleEndian: raw.loadUnaligned(fromByteOffset: index * 2, as: Int16.self))
          samples[index] = Float(sample) * scale
        }
      }
      return WakeDecoder.decode(samples, spotter, stream)
    }
  }

  func close(promise: Promise) {
    run(promise) { [self] in
      release()
      return nil
    }
  }

  /** For the end of the module, when nobody waits for the result. */
  func close() {
    queue.async { self.release() }
  }

  private func closeStream() {
    if let stream { SherpaOnnxDestroyOnlineStream(stream) }
    stream = nil
  }

  private func release() {
    closeStream()
    if let spotter { SherpaOnnxDestroyKeywordSpotter(spotter) }
    spotter = nil
  }

  private static func decode(
    _ samples: [Float], _ spotter: OpaquePointer, _ stream: OpaquePointer
  ) -> [String: Any]? {
    if samples.isEmpty { return nil }
    samples.withUnsafeBufferPointer { buffer in
      SherpaOnnxOnlineStreamAcceptWaveform(stream, sampleRate, buffer.baseAddress, Int32(buffer.count))
    }
    var heard: [String: Any]?
    while SherpaOnnxIsKeywordStreamReady(spotter, stream) == 1 {
      SherpaOnnxDecodeKeywordStream(spotter, stream)
      guard let result = SherpaOnnxGetKeywordResult(spotter, stream) else { continue }
      defer { SherpaOnnxDestroyKeywordResult(result) }
      guard let keyword = result.pointee.keyword, keyword.pointee != 0 else { continue }
      let count = Int(result.pointee.count)
      var seconds: Float = 0
      if count > 0, let times = result.pointee.timestamps { seconds = times[count - 1] - times[0] }
      heard = ["name": String(cString: keyword), "seconds": Double(seconds)]
      // The spotter repeats a match until its stream is reset.
      SherpaOnnxResetKeywordStream(spotter, stream)
    }
    return heard
  }

  private static func load(keywords: String, trailingBlanks: Int) throws -> OpaquePointer {
    // CocoaPods puts the model into the app, or into the framework when the pods are dynamic.
    guard let folder = [Bundle.main, Bundle(for: WakeDecoder.self)].lazy
      .compactMap({ $0.url(forResource: "DaniDexWake", withExtension: "bundle") }).first
    else { throw WakeError.modelMissing }
    let paths = [files.encoder, files.decoder, files.joiner, files.tokens].map {
      folder.appendingPathComponent($0).path
    }
    guard paths.allSatisfy({ FileManager.default.fileExists(atPath: $0) }) else { throw WakeError.modelMissing }

    let strings = (paths + ["cpu", keywords]).map { strdup($0) }
    defer { strings.forEach { free($0) } }
    var config = SherpaOnnxKeywordSpotterConfig()
    config.feat_config.sample_rate = sampleRate
    config.feat_config.feature_dim = 80
    config.model_config.transducer.encoder = UnsafePointer(strings[0])
    config.model_config.transducer.decoder = UnsafePointer(strings[1])
    config.model_config.transducer.joiner = UnsafePointer(strings[2])
    config.model_config.tokens = UnsafePointer(strings[3])
    config.model_config.provider = UnsafePointer(strings[4])
    config.model_config.num_threads = 1
    config.model_config.debug = 0
    config.max_active_paths = 4
    config.num_trailing_blanks = Int32(trailingBlanks)
    config.keywords_buf = UnsafePointer(strings[5])
    config.keywords_buf_size = Int32(keywords.utf8.count)
    guard let spotter = SherpaOnnxCreateKeywordSpotter(&config) else { throw WakeError.modelLoadFailed }
    return spotter
  }
}

private enum WakeError: Error {
  case modelMissing
  case modelLoadFailed
  case streamFailed
  case closed
}
