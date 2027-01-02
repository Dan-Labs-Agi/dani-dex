import CryptoKit
import Foundation
import LocalAuthentication
import Security
import UIKit

/**
 * The vault's key. TypeScript keeps the entries and their sealed values. Values are AES-256-GCM
 * encrypted with a key in the Keychain that iOS only gives out after Face ID, Touch ID or the
 * passcode. The key then stays in the memory of native code for `unlockSeconds`, or until the phone
 * locks. An opened value never reaches JavaScript.
 */
enum VaultKey {
  private static let unlockSeconds: Int64 = 300
  private static let account = "dash.vault.v1"

  private static let lock = NSLock()
  private static var held: (key: SymmetricKey, until: ContinuousClock.Instant)?

  private static let forgetOnLock: NSObjectProtocol = NotificationCenter.default.addObserver(
    forName: UIApplication.protectedDataWillBecomeUnavailableNotification, object: nil, queue: nil
  ) { _ in lock.withLock { held = nil } }

  static func unlocked() -> Bool { key() != nil }

  /** Asks for Face ID, Touch ID or the passcode. Only works while the app is in front. */
  static func unlock(_ reason: String) async -> Bool {
    _ = forgetOnLock
    let context = LAContext()
    guard (try? await context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason)) == true,
      let bytes = stored(context) ?? create(context)
    else { return false }
    let until = ContinuousClock.now.advanced(by: .seconds(unlockSeconds))
    lock.withLock { held = (SymmetricKey(data: bytes), until) }
    return true
  }

  /** Nil outside the unlock window. */
  static func seal(_ value: String) -> String? {
    guard let key = key() else { return nil }
    return try? AES.GCM.seal(Data(value.utf8), using: key).combined?.base64EncodedString()
  }

  /** For typing only: never return, log or store it. */
  static func open(_ blob: String) -> String? {
    guard let key = key(), let data = Data(base64Encoded: blob),
      let box = try? AES.GCM.SealedBox(combined: data), let plain = try? AES.GCM.open(box, using: key)
    else { return nil }
    return String(data: plain, encoding: .utf8)
  }

  private static func key() -> SymmetricKey? {
    lock.withLock {
      if let current = held, ContinuousClock.now < current.until { return current.key }
      held = nil
      return nil
    }
  }

  private static var item: [CFString: Any] {
    [
      kSecClass: kSecClassGenericPassword,
      kSecAttrService: "run.openbot.dash",
      kSecAttrAccount: account,
    ]
  }

  private static func stored(_ context: LAContext) -> Data? {
    var query = item
    query[kSecReturnData] = true
    query[kSecUseAuthenticationContext] = context
    var found: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &found) == errSecSuccess else { return nil }
    return found as? Data
  }

  /** Made on first use, and again when the owner took the passcode away, which deletes the old one. */
  private static func create(_ context: LAContext) -> Data? {
    guard
      let access = SecAccessControlCreateWithFlags(
        nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, .userPresence, nil)
    else { return nil }
    let bytes = SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) }
    var query = item
    query[kSecAttrAccessControl] = access
    query[kSecValueData] = bytes
    query[kSecUseAuthenticationContext] = context
    // An existing key that could not be read is never replaced: its values would be lost.
    return SecItemAdd(query as CFDictionary, nil) == errSecSuccess ? bytes : nil
  }
}
