import AlarmKit
import ExpoModulesCore
import SwiftUI

/**
 * Alarms that ring like those of the Clock app, also in silent mode and when the app is closed. iOS keeps
 * them for the app and does not show them in Clock.
 */
enum AlarmClock {
  static var available: Bool {
    if #available(iOS 26.0, *) { return true }
    return false
  }

  /** Rings once, at the next time that the clock shows this. */
  static func set(hour: Int, minute: Int, label: String) async throws {
    guard #available(iOS 26.0, *) else { throw Exception(name: "E_ALARM", description: "Alarms need iOS 26") }
    let manager = AlarmManager.shared
    if manager.authorizationState == .notDetermined {
      // The question of iOS cannot come up over another app, and the answer would wait for it.
      guard await UIApplication.shared.applicationState == .active else {
        throw Exception(name: "E_ALARM", description: "Open dani-dex once and set an alarm there, so iOS can ask to allow alarms")
      }
      _ = try await manager.requestAuthorization()
    }
    guard manager.authorizationState == .authorized else {
      throw Exception(name: "E_ALARM", description: "Alarms are not allowed. Turn them on for dani-dex in Settings")
    }
    let stop = AlarmButton(text: "Stop", textColor: .white, systemImageName: "stop.circle")
    let alert = AlarmPresentation.Alert(title: LocalizedStringResource(stringLiteral: label), stopButton: stop)
    let attributes = AlarmAttributes<NoDetails>(presentation: AlarmPresentation(alert: alert), tintColor: .blue)
    let time = Alarm.Schedule.Relative.Time(hour: hour, minute: minute)
    _ = try await manager.schedule(
      id: UUID(),
      configuration: .alarm(schedule: .relative(.init(time: time, repeats: .never)), attributes: attributes))
  }
}

@available(iOS 26.0, *)
private struct NoDetails: AlarmMetadata {}
