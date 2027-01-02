import ExpoNotifications
import UIKit
import UserNotifications

/**
 * Asks the owner to allow one action, from a notification with Allow and Deny, or in the app when it
 * is in front. No answer in 60 seconds is a no. `DashPhone` blocks all input for as long as it asks,
 * so that the model cannot answer for the owner.
 *
 * It joins the delegates of expo-notifications, which stays the one delegate of the app.
 */
@MainActor final class OwnerConfirm: NotificationDelegate {
  /** What to ask and what the buttons say, in the language of the app. */
  struct Wording {
    let message: String
    let allow: String
    let deny: String
  }

  private struct Question {
    let id: String
    let wording: Wording
    let answer: (Bool) -> Void
  }

  private nonisolated static let category = "run.openbot.dash.confirm"
  private nonisolated static let allow = "run.openbot.dash.allow"
  private nonisolated static let deny = "run.openbot.dash.deny"
  private static let waitSeconds: UInt64 = 60

  private var question: Question?
  private var alert: UIAlertController?
  private var opened: NSObjectProtocol?

  init() {
    NotificationCenterManager.shared.addDelegate(self)
    // A tap on the notification itself opens the app, which then asks.
    opened = NotificationCenter.default.addObserver(
      forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main
    ) { [weak self] _ in MainActor.assumeIsolated { self?.showAlert() } }
  }

  func close() {
    cancel()
    NotificationCenterManager.shared.removeDelegate(self)
    if let opened { NotificationCenter.default.removeObserver(opened) }
  }

  /** Lets a later question reach the owner while another app is in front. Ask with the app in front. */
  static func prepare() async {
    let center = UNUserNotificationCenter.current()
    guard await center.notificationSettings().authorizationStatus == .notDetermined else { return }
    _ = try? await center.requestAuthorization(options: [.alert, .sound, .badge])
  }

  func ask(_ wording: Wording) async -> Bool {
    await withCheckedContinuation { done in
      ask(wording) { done.resume(returning: $0) }
    }
  }

  private func ask(_ wording: Wording, answer: @escaping (Bool) -> Void) {
    if question != nil { return answer(false) }
    let asked = Question(id: UUID().uuidString, wording: wording, answer: answer)
    question = asked
    Task { [weak self] in
      try? await Task.sleep(nanoseconds: Self.waitSeconds * 1_000_000_000)
      self?.settle(asked.id, allowed: false)
    }
    if UIApplication.shared.applicationState == .active {
      showAlert()
    } else {
      Task { await notify(asked) }
    }
  }

  /** The session ended: whatever is being asked is a no. */
  func cancel() {
    if let question { settle(question.id, allowed: false) }
  }

  private func settle(_ id: String, allowed: Bool) {
    guard let question, question.id == id else { return }
    self.question = nil
    alert?.dismiss(animated: false)
    alert = nil
    let center = UNUserNotificationCenter.current()
    center.removePendingNotificationRequests(withIdentifiers: [id])
    center.removeDeliveredNotifications(withIdentifiers: [id])
    question.answer(allowed)
  }

  private func notify(_ asked: Question) async {
    let center = UNUserNotificationCenter.current()
    // Without the permission nobody would see the question.
    guard await center.notificationSettings().authorizationStatus == .authorized else {
      return settle(asked.id, allowed: false)
    }
    let others = await center.notificationCategories().filter { $0.identifier != Self.category }
    guard question?.id == asked.id else { return }
    center.setNotificationCategories(others.union([Self.buttons(asked.wording)]))
    let content = UNMutableNotificationContent()
    content.title = "Dash"
    content.body = asked.wording.message
    content.sound = .default
    content.categoryIdentifier = Self.category
    do {
      try await center.add(UNNotificationRequest(identifier: asked.id, content: content, trigger: nil))
    } catch {
      settle(asked.id, allowed: false)
    }
  }

  /** Allow needs the phone unlocked, so that nobody else can give it from the Lock Screen. */
  private static func buttons(_ wording: Wording) -> UNNotificationCategory {
    UNNotificationCategory(
      identifier: category,
      actions: [
        UNNotificationAction(identifier: allow, title: wording.allow, options: .authenticationRequired),
        UNNotificationAction(identifier: deny, title: wording.deny, options: .destructive),
      ],
      intentIdentifiers: [], options: .customDismissAction)
  }

  private func showAlert() {
    guard let question, alert == nil, UIApplication.shared.applicationState == .active,
      let front = Self.frontController()
    else { return }
    let shown = UIAlertController(title: "Dash", message: question.wording.message, preferredStyle: .alert)
    shown.addAction(
      UIAlertAction(title: question.wording.deny, style: .cancel) { [weak self] _ in
        self?.settle(question.id, allowed: false)
      })
    shown.addAction(
      UIAlertAction(title: question.wording.allow, style: .default) { [weak self] _ in
        self?.settle(question.id, allowed: true)
      })
    alert = shown
    front.present(shown, animated: true)
  }

  private static func frontController() -> UIViewController? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    let window = scenes.flatMap(\.windows).first(where: \.isKeyWindow)
    var front = window?.rootViewController
    while let next = front?.presentedViewController, !next.isBeingDismissed { front = next }
    return front
  }

  // MARK: NotificationDelegate

  /** expo-notifications calls the completion handler itself after its delegates. */
  nonisolated func didReceive(_ response: UNNotificationResponse, completionHandler: @escaping () -> Void) -> Bool {
    let request = response.notification.request
    guard request.content.categoryIdentifier == Self.category else { return false }
    let action = response.actionIdentifier
    // A tap opens the app, where the question waits.
    if action == UNNotificationDefaultActionIdentifier { return true }
    let id = request.identifier
    Task { @MainActor in self.settle(id, allowed: action == Self.allow) }
    return true
  }
}
