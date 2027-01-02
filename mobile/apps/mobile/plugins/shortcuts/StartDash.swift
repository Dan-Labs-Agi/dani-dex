import AppIntents
import Foundation

// Starts Dash from Siri, the Shortcuts app, the Action Button, the widget and Control Center.
//
// The app target and the widget extension both have this file: iOS finds the action of a button by
// its type in the extension, and runs it in the app, which it opens first. The action only leaves a
// request in the App Group. The app starts to listen after its own lock, so a shortcut cannot pass it
// (`modules/dash/ios/StartRequest.swift`). iOS reads the names when the app is built, so they are English.

struct StartDashIntent: AppIntent {
  static let title: LocalizedStringResource = "Start Dash"
  static let description = IntentDescription("Opens dani-dex and starts talking to Dash.")
  static let openAppWhenRun = true

  func perform() async throws -> some IntentResult {
    UserDefaults(suiteName: "group.run.openbot.mobile")?
      .set(Date().timeIntervalSince1970, forKey: "dash.start-request")
    NotificationCenter.default.post(name: Notification.Name("run.openbot.dash.start"), object: nil)
    return .result()
  }
}
