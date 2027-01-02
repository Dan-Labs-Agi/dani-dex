import AVFoundation
import CoreVideo
import Foundation
import WebRTC

/**
 * The media side of a ChatGPT session: the screen goes out as video, commands come back on a data
 * channel. Sign-in, the signalling request and what the commands mean are in TypeScript. Native
 * because every picture carries its time, which JavaScript cannot add. Equal to `ChatPeer.kt`.
 */
final class ChatPeer: NSObject, @unchecked Sendable {
  private static let ssl: Void = { _ = RTCInitializeSSL() }()
  private static let stepSeconds: TimeInterval = 5
  private static let maxMessage = 65_536
  private static let maxFps: Int32 = 30

  /** False for a typed task, which sends no sound. */
  private let voice: Bool
  private let screen: PhoneScreen
  private let emit: @Sendable (String, String?) -> Void
  private let ended: @Sendable (String?) -> Void
  /** Owns everything below. */
  private let queue = DispatchQueue(label: "run.openbot.dash.chat")
  private let renderer: ScreenRenderer
  private var factory: RTCPeerConnectionFactory?
  private var peer: RTCPeerConnection?
  private var channel: RTCDataChannel?
  private var microphone: RTCAudioTrack?
  private var source: RTCVideoSource?
  private var capturer: RTCVideoCapturer?
  private var offered = false
  private var live = false
  private var closed = false
  /** The one screen that TypeScript found free of payments and secrets. Only its pictures leave. */
  private var approved = -1

  /** `size`: the pixels of the screen. */
  init(
    voice: Bool, screen: PhoneScreen, size: CGSize, emit: @escaping @Sendable (String, String?) -> Void,
    ended: @escaping @Sendable (String?) -> Void
  ) {
    self.voice = voice
    self.screen = screen
    self.emit = emit
    self.ended = ended
    renderer = ScreenRenderer(screenWidth: Int(size.width), screenHeight: Int(size.height))
    super.init()
  }

  private func finish(_ reason: String?) {
    queue.async { [self] in
      if closed { return }
      closed = true
      ended(reason)
    }
  }

  func start() {
    queue.async { [self] in
      _ = Self.ssl
      useLoudspeaker()
      let encoders = DDXDashVideoEncoderFactory(
        picture: { [weak self] number, stamp, width, height in self?.sent(Int(number), stamp, width, height) },
        failed: { [weak self] in self?.finish("Video encoding failed") })
      let factory = RTCPeerConnectionFactory(
        encoderFactory: encoders as? RTCVideoEncoderFactory, decoderFactory: RTCDefaultVideoDecoderFactory())
      self.factory = factory
      let configuration = RTCConfiguration()
      configuration.sdpSemantics = .unifiedPlan
      configuration.bundlePolicy = .maxBundle
      configuration.tcpCandidatePolicy = .disabled
      let constraints = RTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil)
      guard let peer = factory.peerConnection(with: configuration, constraints: constraints, delegate: self) else {
        return finish("WebRTC failed")
      }
      self.peer = peer
      addMedia(peer, factory)
      let data = RTCDataChannelConfiguration()
      data.isNegotiated = true
      data.channelId = 0
      guard let channel = peer.dataChannel(forLabel: "", configuration: data) else { return finish("WebRTC failed") }
      channel.delegate = self
      self.channel = channel
      peer.offer(for: constraints) { [weak self] offer, _ in
        guard let offer else {
          self?.finish("Offer failed")
          return
        }
        peer.setLocalDescription(offer) { [weak self] error in
          if error != nil { self?.finish("Offer failed") }
        }
      }
      queue.asyncAfter(deadline: .now() + Self.stepSeconds * 2) { [weak self] in
        guard let self, !self.offered else { return }
        self.finish("Offer failed")
      }
    }
  }

  private func addMedia(_ peer: RTCPeerConnection, _ factory: RTCPeerConnectionFactory) {
    let sound = RTCRtpTransceiverInit()
    if voice {
      let track = factory.audioTrack(withTrackId: "mic")
      track.isEnabled = false
      microphone = track
      sound.direction = .sendRecv
      peer.addTransceiver(with: track, init: sound)
    } else {
      sound.direction = .sendOnly
      peer.addTransceiver(of: .audio, init: sound)
    }
    let source = factory.videoSource(forScreenCast: true)
    source.adaptOutputFormat(toWidth: Int32(renderer.width), height: Int32(renderer.height), fps: Self.maxFps)
    self.source = source
    capturer = RTCVideoCapturer(delegate: source)
    let picture = RTCRtpTransceiverInit()
    picture.direction = .sendOnly
    let track = factory.videoTrack(with: source, trackId: "screen")
    guard let sender = peer.addTransceiver(with: track, init: picture)?.sender else { return finish("WebRTC failed") }
    // Commands use the coordinates of the picture. On a slow connection WebRTC must drop pictures
    // before it makes them smaller.
    let parameters = sender.parameters
    parameters.degradationPreference = NSNumber(value: RTCDegradationPreference.maintainResolution.rawValue)
    for encoding in parameters.encodings { encoding.maxBitrateBps = 1_500_000 }
    sender.parameters = parameters
  }

  /** The loudspeaker rather than the earpiece, as on a voice call through the speaker. */
  private func useLoudspeaker() {
    if !voice { return }
    let audio = RTCAudioSessionConfiguration.webRTC()
    audio.category = AVAudioSession.Category.playAndRecord.rawValue
    audio.mode = AVAudioSession.Mode.voiceChat.rawValue
    audio.categoryOptions = [.defaultToSpeaker, .allowBluetoothHFP]
    RTCAudioSessionConfiguration.setWebRTC(audio)
  }

  /** The offer leaves once it names every address of this phone. */
  private func gathered() {
    queue.async { [self] in
      guard !closed, !offered, let sdp = peer?.localDescription?.sdp else { return }
      offered = true
      if !sdp.contains("H264/") { return finish("H.264 failed") }
      // TypeScript sends the offer to OpenAI and hands the answer back.
      emit("offer", sdp)
    }
  }

  func answer(_ sdp: String) {
    queue.async { [self] in
      if closed { return }
      peer?.setRemoteDescription(RTCSessionDescription(type: .answer, sdp: sdp)) { [weak self] error in
        if error != nil { self?.finish("Answer failed") }
      }
    }
  }

  /** The service accepted the session: start sharing the screen and listening. */
  func activate() {
    queue.async { [self] in
      if closed || live { return }
      live = true
      microphone?.isEnabled = true
      screen.follow { [weak self] image, number in self?.show(image, number) }
    }
  }

  /** Lets the pictures of one screen out, or with -1 none. */
  func approve(_ number: Int) {
    queue.async { self.approved = number }
  }

  func send(_ message: String) {
    queue.async { [self] in
      if closed { return }
      let buffer = RTCDataBuffer(data: Data(message.utf8), isBinary: false)
      if channel?.sendData(buffer) != true { finish("Connection lost") }
    }
  }

  private func show(_ image: CGImage, _ number: Int) {
    queue.async { [self] in
      guard !closed, live, number == approved, number == screen.now.window, let source, let capturer,
        let pixels = renderer.draw(image)
      else { return }
      CVBufferSetAttachment(
        pixels, DDXDashScreenAttachment as CFString, NSNumber(value: number), .shouldNotPropagate)
      let time = Int64(ProcessInfo.processInfo.systemUptime * 1_000_000_000)
      source.capturer(
        capturer,
        didCapture: RTCVideoFrame(buffer: RTCCVPixelBuffer(pixelBuffer: pixels), rotation: ._0, timeStampNs: time))
    }
  }

  /** A picture leaves the phone. Commands may answer it for as long as its screen stays. */
  private func sent(_ number: Int, _ stamp: Int64, _ width: Int32, _ height: Int32) {
    queue.async { [self] in
      guard !closed, number == screen.now.window else { return }
      if Int(width) != renderer.width || Int(height) != renderer.height { return finish("Video resolution changed") }
      let frame: [String: Any] = [
        "input_window": number, "frame_id": stamp, "input_video_capture_ntp_ms": stamp, "width": width,
        "height": height,
      ]
      guard let json = try? JSONSerialization.data(withJSONObject: frame) else { return }
      emit("frame", String(data: json, encoding: .utf8))
    }
  }

  func close() {
    queue.async { [self] in
      closed = true
      live = false
      screen.follow(nil)
      microphone?.isEnabled = false
      channel?.delegate = nil
      channel?.close()
      peer?.close()
      channel = nil
      peer = nil
      microphone = nil
      capturer = nil
      source = nil
      factory = nil
    }
  }
}

extension ChatPeer: RTCPeerConnectionDelegate {
  func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCPeerConnectionState) {
    if newState == .failed || newState == .disconnected || newState == .closed { finish("Connection lost") }
  }
  func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCIceGatheringState) {
    if newState == .complete { gathered() }
  }
  /** What ChatGPT says is not played, as on Android: Dash answers by acting. */
  func peerConnection(
    _ peerConnection: RTCPeerConnection, didAdd rtpReceiver: RTCRtpReceiver, streams mediaStreams: [RTCMediaStream]
  ) {
    rtpReceiver.track?.isEnabled = false
  }
  func peerConnection(_ peerConnection: RTCPeerConnection, didChange stateChanged: RTCSignalingState) {}
  func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCIceConnectionState) {}
  func peerConnection(_ peerConnection: RTCPeerConnection, didAdd stream: RTCMediaStream) {}
  func peerConnection(_ peerConnection: RTCPeerConnection, didRemove stream: RTCMediaStream) {}
  func peerConnection(_ peerConnection: RTCPeerConnection, didGenerate candidate: RTCIceCandidate) {}
  func peerConnection(_ peerConnection: RTCPeerConnection, didRemove candidates: [RTCIceCandidate]) {}
  func peerConnection(_ peerConnection: RTCPeerConnection, didOpen dataChannel: RTCDataChannel) {}
  func peerConnectionShouldNegotiate(_ peerConnection: RTCPeerConnection) {}
}

extension ChatPeer: RTCDataChannelDelegate {
  func dataChannelDidChangeState(_ dataChannel: RTCDataChannel) {
    if dataChannel.readyState == .closed { finish("Channel closed") }
  }
  func dataChannel(_ dataChannel: RTCDataChannel, didReceiveMessageWith buffer: RTCDataBuffer) {
    guard !buffer.isBinary, buffer.data.count <= Self.maxMessage, let text = String(data: buffer.data, encoding: .utf8)
    else { return finish("Invalid message") }
    queue.async { [self] in
      if !closed { emit("event", text) }
    }
  }
}

/** Draws pictures of the screen at the size that the video has for the whole session. */
private final class ScreenRenderer {
  let width: Int
  let height: Int
  private var pool: CVPixelBufferPool?

  /** 540 on the short side, as `DashVideo.captureSize`: H.264 needs even sides. */
  init(screenWidth: Int, screenHeight: Int) {
    let long = 270 * max(screenWidth, screenHeight) / max(1, min(screenWidth, screenHeight)) * 2
    width = screenWidth > screenHeight ? long : 540
    height = screenWidth > screenHeight ? 540 : long
    let format: [CFString: Any] = [
      kCVPixelBufferIOSurfacePropertiesKey: [:] as CFDictionary,
      kCVPixelBufferWidthKey: width,
      kCVPixelBufferHeightKey: height,
      kCVPixelBufferPixelFormatTypeKey: kCVPixelFormatType_32BGRA,
      kCVPixelBufferCGBitmapContextCompatibilityKey: true,
    ]
    CVPixelBufferPoolCreate(nil, nil, format as CFDictionary, &pool)
  }

  func draw(_ image: CGImage) -> CVPixelBuffer? {
    var made: CVPixelBuffer?
    guard let pool, CVPixelBufferPoolCreatePixelBuffer(nil, pool, &made) == kCVReturnSuccess, let pixels = made,
      CVPixelBufferLockBaseAddress(pixels, []) == kCVReturnSuccess
    else { return nil }
    defer { CVPixelBufferUnlockBaseAddress(pixels, []) }
    guard
      let context = CGContext(
        data: CVPixelBufferGetBaseAddress(pixels), width: width, height: height, bitsPerComponent: 8,
        bytesPerRow: CVPixelBufferGetBytesPerRow(pixels), space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGBitmapInfo.byteOrder32Little.rawValue | CGImageAlphaInfo.premultipliedFirst.rawValue)
    else { return nil }
    context.interpolationQuality = .high
    context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
    return pixels
  }
}
