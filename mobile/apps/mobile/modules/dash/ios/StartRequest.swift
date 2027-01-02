import Foundation

/**
 * A request to start Dash from Siri, a shortcut, the widget or Control Center. The App Intent
 * (`plugins/shortcuts/StartDash.swift`) leaves the time in the App Group, which no other app and no
 * web page can write to. It counts once, and only for a short time.
 */
enum StartRequest {
  /** Posted by the intent when the app runs already. */
  static let posted = Notification.Name("run.openbot.dash.start")

  private static let store = UserDefaults(suiteName: "group.run.openbot.mobile")
  private static let key = "dash.start-request"
  private static let lifetime: TimeInterval = 15

  static func waiting() -> Bool {
    guard let store, store.object(forKey: key) != nil else { return false }
    let age = Date().timeIntervalSince1970 - store.double(forKey: key)
    return age >= 0 && age < lifetime
  }

  static func take() -> Bool {
    let found = waiting()
    store?.removeObject(forKey: key)
    return found
  }
}
