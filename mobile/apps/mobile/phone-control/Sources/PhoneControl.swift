import CoreGraphics
import Foundation

/**
 * The class that the app finds by name after it loads the framework. It only moves the calls of the
 * Objective-C contract to the main actor: the contract says that both sides use the main thread.
 */
@objc(DDXPhoneControl) public final class PhoneControl: NSObject, PhoneControlling {
  private let session = MainActor.assumeIsolated { PhoneSession() }

  public var onStateChange: (() -> Void)? {
    didSet {
      let handler = onStateChange
      MainActor.assumeIsolated { session.onStateChange = handler }
    }
  }
  public var onFrame: ((CGImage, Double) -> Void)? {
    didSet {
      let handler = onFrame
      MainActor.assumeIsolated { session.onFrame = handler }
    }
  }

  public var state: String { MainActor.assumeIsolated { session.state } }
  public var detail: String? { MainActor.assumeIsolated { session.detail } }

  public func connect() { MainActor.assumeIsolated { session.start(pairing: false) } }
  public func pair() { MainActor.assumeIsolated { session.start(pairing: true) } }

  public func disconnect(_ completion: @escaping () -> Void) {
    MainActor.assumeIsolated { session.disconnect(completion) }
  }

  public func tap(x: Double, y: Double, completion: @escaping (Bool) -> Void) {
    MainActor.assumeIsolated { session.tap(x: x, y: y, completion) }
  }

  public func touch(x: Double, y: Double, phase: Int, completion: @escaping (Bool) -> Void) {
    MainActor.assumeIsolated { session.touch(x: x, y: y, phase: phase, completion) }
  }

  public func type(_ text: String, completion: @escaping (Bool) -> Void) {
    MainActor.assumeIsolated { session.typeText(text, completion) }
  }

  public func paste(_ text: String, completion: @escaping (Bool) -> Void) {
    MainActor.assumeIsolated { session.paste(text, completion) }
  }

  public func key(_ name: String, completion: @escaping (Bool) -> Void) {
    MainActor.assumeIsolated { session.key(name, completion) }
  }

  public func openApp(_ bundleIdentifier: String, completion: @escaping (Bool) -> Void) {
    MainActor.assumeIsolated { session.openApp(bundleIdentifier, completion) }
  }

  public func apps(_ completion: @escaping (String?) -> Void) {
    MainActor.assumeIsolated { session.apps(completion) }
  }

  public var frontApp: String? { MainActor.assumeIsolated { session.frontApp } }

  public func releaseAll(_ completion: @escaping () -> Void) {
    MainActor.assumeIsolated { session.releaseAll(completion) }
  }
}
