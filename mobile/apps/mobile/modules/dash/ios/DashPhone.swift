import UIKit

/**
 * A session on this phone: the connection through `PhoneControl.framework`, and the input. It decides
 * nothing about an action, but no touch or key passes unless `PhoneScreen.State.window` allows it,
 * and a command that answers an older screen is refused.
 */
@MainActor final class DashPhone {
  private static let sessionSeconds: TimeInterval = 600
  private static let holdSeconds: UInt64 = 10
  private nonisolated static let connectedKey = "dash.control-connected"

  /** The owner finished the setup once, so that the app may connect again by itself. */
  nonisolated static var connectedBefore: Bool { UserDefaults.standard.bool(forKey: connectedKey) }

  /** The name of the state and its detail, as in the contract. */
  var onControl: ((String, String?) -> Void)?
  var onEnd: ((String?) -> Void)?

  private let screen: PhoneScreen
  private var control: PhoneControlling?
  private var failure: String?
  private let confirm = OwnerConfirm()
  private let keepAlive = KeepAlive()
  private var limit: Timer?
  private var observers: [NSObjectProtocol] = []
  /** When the last input ended, to wait for a picture that shows what it did. */
  private var inputAt = 0.0
  private var held: Int?
  private var expiry: Task<Void, Never>?
  private var reading: (glance: Glance, lines: [[String: Any]])?

  init(screen: PhoneScreen) {
    self.screen = screen
    follow(UIApplication.willEnterForegroundNotification) { $0.inFront = true }
    follow(UIApplication.didEnterBackgroundNotification) { $0.inFront = false }
    follow(UIApplication.protectedDataWillBecomeUnavailableNotification) { $0.locked = true }
    follow(UIApplication.protectedDataDidBecomeAvailableNotification) { $0.locked = false }
  }

  private func follow(_ name: Notification.Name, _ apply: @escaping @Sendable (inout PhoneScreen.State) -> Void) {
    let screen = screen
    observers.append(
      NotificationCenter.default.addObserver(forName: name, object: nil, queue: nil) { _ in screen.change(apply) })
  }

  func close() {
    for observer in observers { NotificationCenter.default.removeObserver(observer) }
    observers = []
    stop()
    confirm.close()
    control?.onFrame = nil
    control?.onStateChange = nil
    control?.disconnect {}
    control = nil
  }

  // MARK: The connection

  var state: (name: String, detail: String?) {
    if let failure { return ("needsAction", failure) }
    return (control?.state ?? "idle", control?.detail)
  }

  func connect(pairing: Bool) {
    guard let control = attached() else { return }
    if pairing { control.pair() } else { control.connect() }
  }

  func disconnect() {
    end(nil)
    control?.disconnect {}
  }

  private func attached() -> PhoneControlling? {
    if let control { return control }
    guard let made = PhoneControlLink.load() else {
      failure = "incompatibleRuntime"
      report()
      return nil
    }
    failure = nil
    control = made
    made.onStateChange = { [weak self] in self?.report() }
    made.onFrame = { [weak self] image, time in self?.screen.receive(image, time) }
    return made
  }

  private func report() {
    let (name, detail) = state
    let ready = name == "ready"
    let lost = screen.now.ready && !ready
    if ready { UserDefaults.standard.set(true, forKey: Self.connectedKey) }
    screen.change {
      $0.ready = ready
      if !ready { $0.shot = nil }
    }
    onControl?(name, detail)
    if lost { end("Phone control was lost") }
  }

  // MARK: The session

  /** Start with the app in front. `subtitle` says what runs, where iOS shows it. */
  func begin(subtitle: String) async {
    await OwnerConfirm.prepare()
    let locked = !UIApplication.shared.isProtectedDataAvailable
    let inFront = UIApplication.shared.applicationState != .background
    screen.change {
      $0.active = true
      $0.asking = false
      $0.holding = false
      $0.locked = locked
      $0.inFront = inFront
    }
    keepAlive.start(subtitle) { [weak self] in self?.end("Stopped by iOS") }
    limit?.invalidate()
    limit = Timer.scheduledTimer(withTimeInterval: Self.sessionSeconds, repeats: false) { [weak self] _ in
      MainActor.assumeIsolated { self?.end("Max session length hit") }
    }
  }

  /** Ends without telling JavaScript, which asked for it. */
  func stop() {
    limit?.invalidate()
    limit = nil
    screen.change {
      $0.active = false
      $0.holding = false
      $0.shot = nil
    }
    expiry?.cancel()
    expiry = nil
    held = nil
    reading = nil
    confirm.cancel()
    keepAlive.stop()
    control?.releaseAll {}
  }

  func end(_ reason: String?) {
    guard screen.now.active else { return }
    stop()
    onEnd?(reason)
  }

  func show(_ text: String) -> Bool { keepAlive.show(text) }

  // MARK: Reading

  /** The newest picture that may be read, and with `fresh` one from after the last input. */
  private func shot(fresh: Bool) async -> PhoneScreen.Shot? {
    let deadline = uptime + 1.5
    while true {
      let now = screen.now
      if now.window >= 0, let shot = now.shot, !fresh || shot.time > inputAt { return shot }
      if !fresh || uptime > deadline { return nil }
      await pause(30)
    }
  }

  /** The text of the screen. `window` is -1 when Dash may not act on it, or when it changed meanwhile. */
  func read(fresh: Bool) async -> [String: Any] {
    guard let shot = await shot(fresh: fresh) else {
      return ["window": -1, "readable": false, "locked": screen.now.locked, "lines": [[String: Any]]()]
    }
    var lines: [[String: Any]]?
    if let reading, reading.glance.same(as: shot.glance) {
      lines = reading.lines
    } else {
      lines = await ScreenText.read(shot.image)
      if let lines { reading = (shot.glance, lines) }
    }
    let now = screen.now
    let window = now.window == shot.generation ? now.window : -1
    return [
      "window": window, "readable": lines != nil, "locked": now.locked, "lines": lines ?? [[String: Any]](),
    ]
  }

  func screenshot() async -> String? {
    guard let shot = await shot(fresh: false) else { return nil }
    return await ScreenText.jpeg(shot.image)
  }

  private var uptime: Double { ProcessInfo.processInfo.systemUptime }

  private func pause(_ milliseconds: Double) async {
    try? await Task.sleep(nanoseconds: UInt64(max(0, milliseconds) * 1_000_000))
  }

  // MARK: Input

  /** The one check before any touch or key. Nil when Dash may not act now. */
  private func admit(_ window: Int?) -> PhoneControlling? {
    let now = screen.now
    guard now.window >= 0, window == nil || window == now.window, held == nil, !now.holding else { return nil }
    return control
  }

  private func leaving() -> PhoneControlling? { screen.now.mayLeave && held == nil ? control : nil }

  /** Runs one gesture. What moves under the finger is still the same screen. */
  private func act(_ run: () async -> Bool) async -> Bool {
    screen.change { $0.holding = true }
    let done = await run()
    screen.change { $0.holding = false }
    inputAt = uptime
    return done
  }

  private func finished(_ run: (@escaping (Bool) -> Void) -> Void) async -> Bool {
    await withCheckedContinuation { done in run { done.resume(returning: $0) } }
  }

  func tap(_ x: Double, _ y: Double, _ window: Int?) async -> Bool {
    guard let control = admit(window) else { return false }
    return await act { await finished { control.tap(x: x, y: y, completion: $0) } }
  }

  /** One finger from one place to another. It rests at the end for `rest` milliseconds. */
  func swipe(
    from: (Double, Double), to: (Double, Double), duration: Double, rest: Double, _ window: Int?
  ) async -> Bool {
    guard let control = admit(window) else { return false }
    return await act {
      let steps = 12
      var phase = 0
      for step in 0...steps {
        // A question to the owner, a lock or a lost picture also stops a gesture that runs.
        guard screen.now.window >= 0 else { break }
        let part = Double(step) / Double(steps)
        let x = from.0 + (to.0 - from.0) * part
        let y = from.1 + (to.1 - from.1) * part
        guard await finished({ control.touch(x: x, y: y, phase: phase, completion: $0) }) else { break }
        phase = 1
        if step == steps {
          await pause(rest)
          return await finished { control.touch(x: to.0, y: to.1, phase: 2, completion: $0) }
        }
        await pause(duration / Double(steps))
      }
      control.releaseAll {}
      return false
    }
  }

  /** A finger that JavaScript puts down, moves and lifts. It lifts by itself after ten seconds. */
  func touch(_ id: Int, _ x: Double, _ y: Double, _ phase: Int, _ window: Int?) async -> Bool {
    if phase == 0 {
      guard let control = admit(window) else { return false }
      held = id
      screen.change { $0.holding = true }
      expiry = Task { [weak self] in
        try? await Task.sleep(nanoseconds: Self.holdSeconds * 1_000_000_000)
        if !Task.isCancelled { self?.release(id) }
      }
      let down = await finished { control.touch(x: x, y: y, phase: 0, completion: $0) }
      if !down { release(id) }
      return down
    }
    guard let control, held == id, screen.now.window >= 0 else {
      release(id)
      return false
    }
    let done = await finished { control.touch(x: x, y: y, phase: phase, completion: $0) }
    if phase == 2 || !done { release(id, lifted: done) }
    return done
  }

  func release(_ id: Int, lifted: Bool = false) {
    guard held == id else { return }
    held = nil
    expiry?.cancel()
    expiry = nil
    inputAt = uptime
    if lifted {
      screen.change { $0.holding = false }
    } else {
      control?.releaseAll { [weak self] in self?.screen.change { $0.holding = false } }
    }
  }

  func type(_ text: String, _ window: Int?) async -> Bool {
    guard !text.isEmpty, text.utf8.allSatisfy({ (32...126).contains($0) }), let first = admit(window) else {
      return false
    }
    var control = first
    var rest = Substring(text)
    while true {
      let part = String(rest.prefix(24))
      rest = rest.dropFirst(24)
      let done = await finished { control.type(part, completion: $0) }
      inputAt = uptime
      if !done || rest.isEmpty { return done }
      // The text itself changes the screen, so only the other rules hold for the rest of it.
      guard let next = admit(nil) else { return false }
      control = next
    }
  }

  /** Text that has no keys goes through the clipboard. Never a secret: other apps can read it there. */
  func paste(_ text: String, _ window: Int?) async -> Bool {
    guard !text.isEmpty, let control = admit(window) else { return false }
    let done = await finished { control.paste(text, completion: $0) }
    inputAt = uptime
    return done
  }

  /** The buttons of the phone do not act on what the screen shows. */
  private static let buttons: Set<String> = ["home", "lock", "volumeUp", "volumeDown"]

  func key(_ name: String, _ window: Int?) async -> Bool {
    guard let control = Self.buttons.contains(name) ? leaving() : admit(window) else { return false }
    let done = await finished { control.key(name, completion: $0) }
    inputAt = uptime
    return done
  }

  func open(_ bundle: String) async -> Bool {
    guard let control = leaving() else { return false }
    let done = await finished { control.openApp(bundle, completion: $0) }
    inputAt = uptime
    return done
  }

  /** JSON, as in the contract. Nil when iOS does not tell. */
  func apps() async -> String? {
    guard screen.now.ready, let control else { return nil }
    return await withCheckedContinuation { done in control.apps { done.resume(returning: $0) } }
  }

  var front: String? { control?.frontApp }

  // MARK: The owner

  /** All input is refused while this asks, and until the question is off the screen again. */
  func ask(_ wording: OwnerConfirm.Wording) async -> Bool {
    await asked(wording) != nil
  }

  /** Nil for a no. Else whether the screen looks again as it did before the question. */
  private func asked(_ wording: OwnerConfirm.Wording) async -> Bool? {
    let before = screen.now
    guard before.active, !before.asking else { return nil }
    screen.change { $0.asking = true }
    defer { screen.change { $0.asking = false } }
    guard await confirm.ask(wording), screen.now.active else { return nil }
    let answered = uptime
    while uptime < answered + 4, screen.now.active {
      await pause(100)
      // The notification takes a moment to leave.
      guard let old = before.shot, let shot = screen.now.shot, shot.time > answered + 0.5 else { continue }
      if shot.glance.looksLike(old.glance) { return true }
    }
    return false
  }

  /**
   * Types a saved secret after the owner allowed this one fill. It is not always known which app is in
   * front, so the owner's yes stands in for the list of apps that Android checks.
   */
  func fill(_ blob: String, _ wording: OwnerConfirm.Wording) async -> Bool {
    guard VaultKey.unlocked(), admit(nil) != nil else { return false }
    // The owner said yes to the screen that they saw.
    guard await asked(wording) == true, let text = VaultKey.open(blob) else { return false }
    return await type(text, nil)
  }
}
