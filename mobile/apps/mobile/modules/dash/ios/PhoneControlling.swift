import CoreGraphics
import Foundation

/**
 * Control of other apps on iOS 27, which `PhoneControl.framework` provides. The app supports older
 * iOS versions, so it never links the framework: it loads it at run time and talks to it through
 * this Objective-C protocol, which both sides compile under the same runtime name.
 *
 * Main thread only. Coordinates are fractions of the portrait screen, 0..<1 from the top left.
 * A completion gives false when nothing was done, or when it is not known that all of it was.
 */
@objc(DDXPhoneControlling) public protocol PhoneControlling: NSObjectProtocol {
  /**
   * idle, startingTunnel, pairingRequired, pairing, chooseDevice, connecting, checkingReadiness,
   * ready, needsAction or stopping.
   */
  var state: String { get }
  /** The pairing code while pairing, or the name of the issue while needsAction. */
  var detail: String? { get }
  var onStateChange: (() -> Void)? { get set }
  /** Each new picture of the screen and the time it was taken, in `ProcessInfo.systemUptime`. */
  var onFrame: ((CGImage, Double) -> Void)? { get set }

  func connect()
  func pair()
  func disconnect(_ completion: @escaping () -> Void)

  func tap(x: Double, y: Double, completion: @escaping (Bool) -> Void)
  /** phase: 0 began, 1 moved, 2 ended. */
  func touch(x: Double, y: Double, phase: Int, completion: @escaping (Bool) -> Void)
  /** Printable US-ASCII, typed key by key. */
  func type(_ text: String, completion: @escaping (Bool) -> Void)
  /** home, enter, backspace, tab or escape. */
  func key(_ name: String, completion: @escaping (Bool) -> Void)
  func openApp(_ bundleIdentifier: String, completion: @escaping (Bool) -> Void)
  func releaseAll(_ completion: @escaping () -> Void)
}
