import CellUse
import CellUseRuntime
import CoreGraphics
import DeviceHubClient
import DeviceHubCore
import DeviceHubLive
import DeviceHubTransport
import Foundation
import PhoneLaunch

/** One connection to this phone, and the input that goes through it one action at a time. */
@MainActor final class PhoneSession {
  private struct NotDone: Error {}

  /** The name of this app in Settings > Privacy & Security > Developer Mode, and of its VPN. */
  private static let appName = "Dani Dex"
  /** Keep this value: a new one loses the saved pairing. */
  private static let pairingService = "run.openbot.mobile.phone-control"
  private static let tunnelKey = "DaniDexPhoneTunnelBundleIdentifier"
  private static let lastDeviceKey = "phone-control.last-device"
  /** The longest text that cell-use sends as one action. */
  private static let textLimit = 32
  /** The time that an app gets to take the text, before the clipboard gets its old content back. */
  private static let pasteTime = Duration.milliseconds(500)

  private(set) var state = "idle"
  private(set) var detail: String?
  var onStateChange: (() -> Void)?
  var onFrame: ((CGImage, Double) -> Void)?

  private var connection: CellUseConnection?
  private var screen: (width: Int, height: Int)?
  /** A new value makes the input that waits, and the input that is half done, stop. */
  private var epoch = 0
  private var lastAction: Task<Void, Never>?
  private var restarting = false

  // MARK: Connection

  func start(pairing: Bool) {
    guard !restarting else { return }
    guard let connection = connection ?? makeConnection() else { return }
    guard case .needsAction = connection.state else {
      begin(connection, pairing: pairing)
      return
    }
    // After a failure, the connection ignores a start until its cleanup is done. Wait for that.
    restarting = true
    Task {
      await connection.disconnect()
      // A disconnect of the app during the wait wins.
      guard self.restarting else { return }
      self.restarting = false
      self.begin(connection, pairing: pairing)
    }
  }

  func disconnect(_ completion: @escaping () -> Void) {
    restarting = false
    epoch += 1
    Task {
      await self.connection?.disconnect()
      if self.connection == nil { self.show("idle") }
      completion()
    }
  }

  private func begin(_ connection: CellUseConnection, pairing: Bool) {
    if pairing { connection.pair() } else { connection.connect() }
  }

  private func makeConnection() -> CellUseConnection? {
    show("startingTunnel")
    guard let tunnel = Bundle.main.object(forInfoDictionaryKey: Self.tunnelKey) as? String else {
      show("needsAction", String(describing: PhoneSetupIssue.tunnel))
      return nil
    }
    do {
      let made = try CellUseConnection(
        configuration: .init(
          appName: Self.appName, providerBundleIdentifier: tunnel, pairingService: Self.pairingService),
        nativeSessions: try .deviceHubLive(probeScreenshots: true))
      made.onStateChange = { [weak self] in self?.receive($0) }
      made.onFrame = { [weak self] in self?.receive($0) }
      connection = made
      return made
    } catch {
      show("needsAction", String(describing: PhoneSetupIssue.incompatibleRuntime))
      return nil
    }
  }

  private func receive(_ next: PhoneConnectionState) {
    guard !restarting else { return }
    switch next {
    case .idle:
      stopInput()
      show("idle")
    case .startingTunnel: show("startingTunnel")
    case .pairingRequired: show("pairingRequired")
    case .pairing(let code): show("pairing", code)
    case .chooseDevice(let devices): choose(devices)
    case .connecting: show("connecting")
    case .checkingReadiness: show("checkingReadiness")
    case .ready:
      UserDefaults.standard.set(connection?.sessionDeviceID, forKey: Self.lastDeviceKey)
      show("ready")
    case .needsAction(let issue):
      stopInput()
      show("needsAction", String(describing: issue))
    case .stopping:
      stopInput()
      show("stopping")
    }
  }

  /** The tunnel only reaches this phone, so of several pairings the one that worked last is right. */
  private func choose(_ devices: [PhonePairedDevice]) {
    guard let last = UserDefaults.standard.string(forKey: Self.lastDeviceKey),
      devices.contains(where: { $0.id == last })
    else {
      show("chooseDevice")
      return
    }
    // The connection takes a new start only after this callback returns.
    let attempt = epoch
    Task {
      guard attempt == self.epoch else { return }
      self.connection?.connect(deviceID: last)
    }
  }

  private func receive(_ frame: RemoteDisplayFrame) {
    screen = (frame.image.width, frame.image.height)
    let age = Date().timeIntervalSince(frame.metadata.receivedAt)
    onFrame?(frame.image, ProcessInfo.processInfo.systemUptime - age)
  }

  private func show(_ next: String, _ nextDetail: String? = nil) {
    guard next != state || nextDetail != detail else { return }
    state = next
    detail = nextDetail
    onStateChange?()
  }

  // MARK: Input

  func tap(x: Double, y: Double, _ completion: @escaping (Bool) -> Void) {
    perform(completion) { valid in try await self.deliver(.tap(x: x, y: y), valid) }
  }

  func touch(x: Double, y: Double, phase: Int, _ completion: @escaping (Bool) -> Void) {
    perform(completion) { valid in
      let phases: [PhoneInputEvent.Phase] = [.began, .moved, .ended]
      guard phases.indices.contains(phase), (0..<1).contains(x), (0..<1).contains(y) else { throw NotDone() }
      do {
        guard valid() else { throw NotDone() }
        try await self.send(.touch(x: x, y: y, phase: phases[phase]))
      } catch {
        // Do not leave a finger on the screen when a later part of the gesture cannot go out.
        try? await self.send(.releaseAll)
        throw error
      }
    }
  }

  func typeText(_ text: String, _ completion: @escaping (Bool) -> Void) {
    perform(completion) { valid in
      // Check all of the text before the first key.
      let keys = Array(text)
      guard !keys.isEmpty, text.utf8.allSatisfy({ (32...126).contains($0) }) else { throw NotDone() }
      for start in stride(from: 0, to: keys.count, by: Self.textLimit) {
        let part = String(keys[start..<min(start + Self.textLimit, keys.count)])
        try await self.deliver(.typeText(part), valid)
      }
    }
  }

  /** For text that has no keys, such as other scripts, emoji and new lines. */
  func paste(_ text: String, _ completion: @escaping (Bool) -> Void) {
    perform(completion) { valid in
      guard valid(), !text.isEmpty, !text.utf8.contains(0), let connection = self.connection else { throw NotDone() }
      do {
        _ = try await self.call(ddx_clipboard_begin(text))
        // The screen may have changed while the text went to the clipboard.
        guard valid() else { throw NotDone() }
        try await connection.send(.keyTap(.character("v"), modifiers: .command))
        try await Task.sleep(for: Self.pasteTime)
      } catch {
        _ = try? await self.call(ddx_clipboard_restore_begin())
        throw error
      }
      // The text is in the field, also when the old content does not come back.
      _ = try? await self.call(ddx_clipboard_restore_begin())
    }
  }

  func apps(_ completion: @escaping (String?) -> Void) {
    let previous = lastAction
    lastAction = Task {
      await previous?.value
      completion(try? await self.call(ddx_apps_begin()))
    }
  }

  var frontApp: String? { Self.taken(ddx_front_app()) }

  /** Waits for a call to the services of the phone and gives its answer. */
  private func call(_ number: UInt64) async throws -> String? {
    guard number != 0 else { throw NotDone() }
    let deadline = ContinuousClock.now.advanced(by: .seconds(6))
    var status: Int32 = 0
    while status == 0, ContinuousClock.now < deadline {
      try? await Task.sleep(for: .milliseconds(20))
      status = ddx_call_poll(number)
    }
    let answer = Self.taken(ddx_call_end(number))
    guard status == 1 else { throw NotDone() }
    return answer
  }

  private static func taken(_ text: UnsafeMutablePointer<CChar>?) -> String? {
    guard let text else { return nil }
    defer { ddx_text_free(text) }
    return String(cString: text)
  }

  func key(_ name: String, _ completion: @escaping (Bool) -> Void) {
    perform(completion) { valid in
      let command: DeviceCommand
      switch name {
      case "home": command = .buttonTap(.home)
      case "lock": command = .buttonTap(.lock)
      case "volumeUp": command = .buttonTap(.volumeUp)
      case "volumeDown": command = .buttonTap(.volumeDown)
      case "selectAll": command = .keyTap(.character("a"), modifiers: .command)
      case "enter": command = .keyTap(.return, modifiers: [])
      case "backspace": command = .keyTap(.delete, modifiers: [])
      case "tab": command = .keyTap(.tab, modifiers: [])
      case "escape": command = .keyTap(.escape, modifiers: [])
      default: throw NotDone()
      }
      guard valid(), let connection = self.connection else { throw NotDone() }
      try await connection.send(command)
    }
  }

  func openApp(_ bundleIdentifier: String, _ completion: @escaping (Bool) -> Void) {
    perform(completion) { valid in
      guard valid(), ddx_launch_available() else { throw NotDone() }
      let attempt = self.epoch
      let request = ddx_launch_begin(bundleIdentifier)
      guard request != 0 else { throw NotDone() }
      defer { _ = ddx_launch_poll(request, true) }
      let deadline = ContinuousClock.now.advanced(by: .seconds(4))
      // The picture can stop for a moment while the apps change, so only the end of the session counts.
      while attempt == self.epoch, ContinuousClock.now < deadline {
        switch ddx_launch_poll(request, false) {
        case 1: return
        case 0: try await Task.sleep(for: .milliseconds(20))
        default: throw NotDone()
        }
      }
      throw NotDone()
    }
  }

  func releaseAll(_ completion: @escaping () -> Void) {
    stopInput()
    let previous = lastAction
    lastAction = Task {
      await previous?.value
      try? await self.send(.releaseAll)
      completion()
    }
  }

  private func stopInput() { epoch += 1 }

  /**
   * Runs one action after the one before it, so the events of a gesture keep their order. `valid` says
   * whether the action can still send: the same session, with a fresh portrait screen and the input.
   */
  private func perform(
    _ completion: @escaping (Bool) -> Void,
    _ action: @escaping @MainActor (_ valid: @escaping @MainActor () -> Bool) async throws -> Void
  ) {
    let attempt = epoch
    let previous = lastAction
    lastAction = Task {
      await previous?.value
      do {
        try await action { attempt == self.epoch && self.connection?.state.isReady == true }
        completion(attempt == self.epoch)
      } catch {
        completion(false)
      }
    }
  }

  private func deliver(_ action: PhoneAction, _ valid: @MainActor () -> Bool) async throws {
    try await PhoneInputDelivery.deliver(
      action, contextIsValid: valid, send: { event in try await self.send(event) })
  }

  private func send(_ event: PhoneInputEvent) async throws {
    guard let connection, let screen else { throw NotDone() }
    try await connection.send(
      CellUseRuntime.nativeCommand(event, width: screen.width, height: screen.height))
  }
}
