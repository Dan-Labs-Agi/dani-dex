import Foundation
import UserNotifications

struct Alert: Codable {
  let id: Int
  let kind: String
  let label: String
  /** Epoch milliseconds. */
  let at: Double
}

/**
 * Timers and reminders as local notifications, so iOS shows them when the app is suspended or
 * closed. While the app runs, a timer also hands each one to JavaScript to play on the glasses.
 */
final class Alerts {
  static let shared = Alerts()
  var onFire: ((Alert) -> Void)?

  private let queue = DispatchQueue(label: "run.openbot.glasses.alerts")
  private var timers: [Int: DispatchSourceTimer] = [:]
  private let defaults = UserDefaults.standard

  private func all() -> [Alert] {
    guard let saved = defaults.data(forKey: "dani_alerts") else { return [] }
    return (try? JSONDecoder().decode([Alert].self, from: saved)) ?? []
  }

  private func save(_ alerts: [Alert]) {
    defaults.set(try? JSONEncoder().encode(alerts), forKey: "dani_alerts")
  }

  private func json<T: Encodable>(_ value: T) -> String {
    (try? JSONEncoder().encode(value)).flatMap { String(data: $0, encoding: .utf8) } ?? "[]"
  }

  func list() -> String { queue.sync { json(all()) } }

  func add(kind: String, label: String, at: Double) -> String {
    queue.sync {
      let id = max(defaults.integer(forKey: "dani_alerts_next"), 1)
      defaults.set(id + 1, forKey: "dani_alerts_next")
      let alert = Alert(id: id, kind: kind, label: label, at: at)
      save(all() + [alert])
      arm(alert)
      return json(alert)
    }
  }

  func remove(_ ids: [Int]) {
    queue.sync {
      for id in ids { timers.removeValue(forKey: id)?.cancel() }
      UNUserNotificationCenter.current().removePendingNotificationRequests(
        withIdentifiers: ids.map(identifier))
      save(all().filter { !ids.contains($0.id) })
    }
  }

  /** Re-arms what is waiting after a restart, and hands over anything already due. */
  func rearm() {
    queue.async { [self] in
      let now = Date().timeIntervalSince1970 * 1000
      for alert in all() {
        if alert.at <= now { fire(alert.id) } else { arm(alert) }
      }
    }
  }

  private func identifier(_ id: Int) -> String { "dani-alert-\(id)" }

  private func arm(_ alert: Alert) {
    let seconds = max(alert.at / 1000 - Date().timeIntervalSince1970, 1)
    let content = UNMutableNotificationContent()
    let name = alert.label.trimmingCharacters(in: .whitespaces).isEmpty ? "" : alert.label
    content.title = alert.kind == "timer" ? "Timer done" : "Reminder"
    content.body =
      alert.kind == "timer"
      ? "Your \(name) timer is done.".replacingOccurrences(of: "  ", with: " ")
      : "Reminder: \(alert.label)"
    content.sound = .default
    let request = UNNotificationRequest(
      identifier: identifier(alert.id), content: content,
      trigger: UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false))
    let center = UNUserNotificationCenter.current()
    center.requestAuthorization(options: [.alert, .sound]) { _, _ in center.add(request) }

    timers.removeValue(forKey: alert.id)?.cancel()
    let timer = DispatchSource.makeTimerSource(queue: queue)
    timer.schedule(wallDeadline: .now() + seconds)
    timer.setEventHandler { [weak self] in self?.fire(alert.id) }
    timers[alert.id] = timer
    timer.resume()
  }

  /** Runs on `queue`. */
  private func fire(_ id: Int) {
    timers.removeValue(forKey: id)?.cancel()
    let alerts = all()
    guard let alert = alerts.first(where: { $0.id == id }) else { return }
    save(alerts.filter { $0.id != id })
    onFire?(alert)
  }
}
