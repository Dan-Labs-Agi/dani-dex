import Foundation
import UIKit

/** Loads `PhoneControl.framework`, which only builds for installing directly carry. */
enum PhoneControlLink {
  private static let url = Bundle.main.privateFrameworksURL?.appendingPathComponent("PhoneControl.framework")

  /** Whether this build and this iOS version can control the phone. Loads nothing. */
  static let available: Bool = {
    let needed = OperatingSystemVersion(majorVersion: 27, minorVersion: 0, patchVersion: 0)
    guard ProcessInfo.processInfo.isOperatingSystemAtLeast(needed), let url else { return false }
    return FileManager.default.fileExists(atPath: url.path)
  }()

  /** Main thread only, as everything in the contract. */
  static func load() -> PhoneControlling? {
    guard available, let url, let bundle = Bundle(url: url), bundle.load(),
      let type = NSClassFromString("DDXPhoneControl") as? NSObject.Type
    else { return nil }
    return type.init() as? PhoneControlling
  }
}
