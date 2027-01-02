import AVFoundation
import ExpoModulesCore
import UIKit

/**
 * The iOS calls that JavaScript cannot make itself. What Dash does with them is in
 * `src/features/dash`, where `model/ios-phone.ts` turns them into the calls that Android has.
 *
 * Audio and the start request work in every build. What needs `PhoneControl.framework` refuses
 * without it: `isSupported` says which build this is.
 */
public class DashModule: Module {
  private let screen = PhoneScreen()
  @MainActor private var made: DashPhone?
  @MainActor private var peer: ChatPeer?
  @MainActor private var signIn = UIBackgroundTaskIdentifier.invalid
  private var audio: PhoneAudio?
  private var started: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("DaniDexDash")

    Events("onEnd", "onAudio", "onAudioFailed", "onChat", "onControl", "onStartRequest")

    OnCreate {
      self.screen.onInterrupt { [weak self] in
        self?.sendEvent("onChat", ["type": "interrupt", "value": nil])
      }
      self.started = NotificationCenter.default.addObserver(
        forName: StartRequest.posted, object: nil, queue: nil
      ) { [weak self] _ in self?.sendEvent("onStartRequest", [:]) }
    }

    OnDestroy {
      if let started = self.started { NotificationCenter.default.removeObserver(started) }
      self.audio?.close()
      Task { @MainActor in
        self.peer?.close()
        self.made?.close()
      }
    }

    // MARK: starting from outside the app

    Function("hasStartRequest") { () -> Bool in StartRequest.waiting() }
    Function("takeStartRequest") { () -> Bool in StartRequest.take() }

    // MARK: the microphone and speaker

    AsyncFunction("askMicrophone") { (promise: Promise) in
      AVAudioSession.sharedInstance().requestRecordPermission { promise.resolve($0) }
    }
    AsyncFunction("startAudio") { (rate: Int) in
      self.audio?.close()
      self.audio = PhoneAudio(
        rate: rate,
        heard: { [weak self] pcm in self?.sendEvent("onAudio", ["data": pcm.base64EncodedString()]) },
        failed: { [weak self] in self?.sendEvent("onAudioFailed", [:]) })
      self.audio?.start()
    }
    Function("playAudio") { (data: String) in
      if let pcm = Data(base64Encoded: data) { self.audio?.play(pcm) }
    }
    Function("hushAudio") { self.audio?.hush() }
    Function("stopAudio") {
      self.audio?.close()
      self.audio = nil
    }

    // MARK: signing in to ChatGPT

    /** Keeps the loopback listener alive should the owner look at another app, such as for a code. */
    AsyncFunction("startSignIn") { () async in
      await self.holdSignIn(true)
    }
    AsyncFunction("stopSignIn") { () async in
      await self.holdSignIn(false)
    }

    // MARK: the connection to the phone

    Function("isSupported") { () -> Bool in PhoneControlLink.available }
    Function("isEnabled") { () -> Bool in self.screen.now.ready }
    AsyncFunction("controlState") { () async -> [String: Any?] in
      let state = await self.phone().state
      return ["state": state.name, "detail": state.detail, "known": DashPhone.connectedBefore]
    }
    AsyncFunction("connectControl") { (pairing: Bool) async in
      await self.phone().connect(pairing: pairing)
    }
    AsyncFunction("disconnectControl") { () async in
      await self.phone().disconnect()
    }

    // MARK: the session

    AsyncFunction("start") { (subtitle: String) async in
      await self.phone().begin(subtitle: subtitle)
    }
    AsyncFunction("stop") { () async in
      await self.stop()
    }
    Function("window") { () -> Int? in
      let now = self.screen.now
      return now.active ? now.window : nil
    }
    Function("locked") { () -> Bool in self.screen.now.locked }
    AsyncFunction("show") { (text: String) async -> Bool in
      await self.phone().show(text)
    }
    Function("setSecure") { (secure: Bool) in
      self.screen.change { $0.secure = secure }
    }

    // MARK: the screen

    AsyncFunction("read") { (fresh: Bool) async -> [String: Any] in
      await self.phone().read(fresh: fresh)
    }
    AsyncFunction("screenshot") { () async -> String? in
      await self.phone().screenshot()
    }

    // MARK: input, with places as fractions of the screen

    AsyncFunction("tap") { (x: Double, y: Double, window: Int?) async -> Bool in
      await self.phone().tap(x, y, window)
    }
    /** `path` is x, y, x, y. */
    AsyncFunction("swipe") { (path: [Double], duration: Double, rest: Double, window: Int?) async -> Bool in
      guard path.count == 4 else { return false }
      return await self.phone().swipe(
        from: (path[0], path[1]), to: (path[2], path[3]), duration: duration, rest: rest, window)
    }
    /** phase: 0 down, 1 moved, 2 up. */
    AsyncFunction("touch") { (id: Int, x: Double, y: Double, phase: Int, window: Int?) async -> Bool in
      await self.phone().touch(id, x, y, phase, window)
    }
    AsyncFunction("release") { (id: Int) async in
      await self.phone().release(id)
    }
    AsyncFunction("type") { (text: String, window: Int?) async -> Bool in
      await self.phone().type(text, window)
    }
    AsyncFunction("paste") { (text: String, window: Int?) async -> Bool in
      await self.phone().paste(text, window)
    }
    AsyncFunction("key") { (name: String, window: Int?) async -> Bool in
      await self.phone().key(name, window)
    }
    AsyncFunction("open") { (bundle: String) async -> Bool in
      await self.phone().open(bundle)
    }

    AsyncFunction("apps") { () async -> String? in
      await self.phone().apps()
    }
    AsyncFunction("front") { () async -> String? in
      await self.phone().front
    }

    // MARK: the owner

    AsyncFunction("confirm") { (message: String, allow: String, deny: String) async -> Bool in
      await self.phone().ask(OwnerConfirm.Wording(message: message, allow: allow, deny: deny))
    }

    // MARK: the vault

    Function("vaultUnlocked") { () -> Bool in VaultKey.unlocked() }
    AsyncFunction("vaultUnlock") { (reason: String) async -> Bool in
      await VaultKey.unlock(reason)
    }
    Function("vaultSeal") { (value: String) -> String? in VaultKey.seal(value) }
    /** Asks the owner itself, so that no caller can leave the question out. */
    AsyncFunction("vaultFill") { (blob: String, message: String, allow: String, deny: String) async -> Bool in
      await self.phone().fill(blob, OwnerConfirm.Wording(message: message, allow: allow, deny: deny))
    }

    // MARK: ChatGPT

    AsyncFunction("chatStart") { (voice: Bool) async in
      await self.startChat(voice)
    }
    AsyncFunction("chatAnswer") { (sdp: String) async in
      await self.peer?.answer(sdp)
    }
    AsyncFunction("chatSend") { (message: String) async in
      await self.peer?.send(message)
    }
    AsyncFunction("chatActivate") { () async in
      await self.peer?.activate()
    }
    AsyncFunction("chatApprove") { (window: Int) async in
      await self.peer?.approve(window)
    }
  }

  @MainActor private func phone() -> DashPhone {
    if let made { return made }
    let phone = DashPhone(screen: screen)
    phone.onControl = { [weak self] state, detail in
      self?.sendEvent("onControl", ["state": state, "detail": detail])
    }
    phone.onEnd = { [weak self] reason in
      self?.peer?.close()
      self?.peer = nil
      self?.sendEvent("onEnd", ["reason": reason])
    }
    made = phone
    return phone
  }

  @MainActor private func stop() {
    peer?.close()
    peer = nil
    made?.stop()
  }

  @MainActor private func startChat(_ voice: Bool) {
    peer?.close()
    let chat = ChatPeer(
      voice: voice, screen: screen, size: UIScreen.main.nativeBounds.size,
      emit: { [weak self] type, value in self?.sendEvent("onChat", ["type": type, "value": value]) },
      ended: { [weak self] reason in
        Task { @MainActor in
          guard let self else { return }
          self.stop()
          self.sendEvent("onChat", ["type": "end", "value": reason])
        }
      })
    peer = chat
    chat.start()
  }

  @MainActor private func holdSignIn(_ hold: Bool) {
    if signIn != .invalid { UIApplication.shared.endBackgroundTask(signIn) }
    signIn = .invalid
    if !hold { return }
    signIn = UIApplication.shared.beginBackgroundTask { [weak self] in
      MainActor.assumeIsolated { self?.holdSignIn(false) }
    }
  }
}
