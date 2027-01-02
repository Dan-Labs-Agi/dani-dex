import CoreGraphics
import Foundation

/**
 * The newest picture of the phone and whether Dash may act on it. Any thread: JavaScript asks from
 * its own thread, and pictures are compared on a queue.
 */
final class PhoneScreen: @unchecked Sendable {
  struct Shot {
    let image: CGImage
    let glance: Glance
    let time: Double
    let generation: Int
  }

  struct State {
    /** A session runs. */
    var active = false
    /** The connection to the phone works. */
    var ready = false
    /** A question waits for the owner. */
    var asking = false
    /** The vault screen is open. */
    var secure = false
    var locked = false
    /** The app itself is in front. */
    var inFront = true
    /** A finger is down. */
    var holding = false
    var shot: Shot?

    fileprivate var watch = ScreenWatch()
    fileprivate var waiting: (image: CGImage, time: Double)?
    fileprivate var working = false

    /**
     * The number of the screen, or -1 while Dash may not act. Every rule for input is here: a picture
     * of at most two seconds ago, no open question, an unlocked phone and another app in front.
     */
    var window: Int {
      guard active, ready, !asking, !secure, !locked, !inFront, let shot,
        ProcessInfo.processInfo.systemUptime - shot.time <= 2
      else { return -1 }
      return watch.generation
    }

    /** For what only leaves a screen, or opens an app: an old picture does not matter. */
    var mayLeave: Bool { active && ready && !asking && !locked && !holding }
  }

  private let pictures = DispatchQueue(label: "run.openbot.dash.pictures", qos: .userInitiated)
  private let lock = NSLock()
  private var state = State()
  private var picture: (@Sendable (CGImage, Int) -> Void)?
  private var interrupted: (@Sendable () -> Void)?

  var now: State {
    lock.lock()
    defer { lock.unlock() }
    return state
  }

  func change(_ apply: (inout State) -> Void) {
    lock.lock()
    defer { lock.unlock() }
    apply(&state)
  }

  /** Runs each time that another screen comes up. */
  func onInterrupt(_ interrupted: @escaping @Sendable () -> Void) {
    lock.lock()
    defer { lock.unlock() }
    self.interrupted = interrupted
  }

  /** Gets each picture, with the number of its screen. */
  func follow(_ picture: (@Sendable (CGImage, Int) -> Void)?) {
    lock.lock()
    defer { lock.unlock() }
    self.picture = picture
  }

  /** A newer picture replaces one that still waits. */
  func receive(_ image: CGImage, _ time: Double) {
    var idle = false
    change {
      guard $0.active else { return }
      $0.waiting = (image, time)
      idle = !$0.working
      $0.working = true
    }
    if idle { pictures.async { self.work() } }
  }

  private func work() {
    while let next = take() {
      guard let glance = Glance(next.image) else { continue }
      var changed = false
      var number = 0
      change {
        changed = $0.watch.see(glance, at: next.time, holding: $0.holding)
        number = $0.watch.generation
        $0.shot = Shot(image: next.image, glance: glance, time: next.time, generation: number)
      }
      lock.lock()
      let picture = self.picture
      let interrupted = self.interrupted
      lock.unlock()
      if changed { interrupted?() }
      picture?(next.image, number)
    }
  }

  private func take() -> (image: CGImage, time: Double)? {
    lock.lock()
    defer { lock.unlock() }
    let next = state.waiting
    state.waiting = nil
    if next == nil { state.working = false }
    return next
  }
}
