import BackgroundTasks
import UIKit

/**
 * Keeps a session going behind other apps. A voice session has the audio background mode. iOS 26 also
 * shows the session to the owner as a running task, which they can stop there.
 */
@MainActor final class KeepAlive {
  private static let title = "Dash"
  private static let sessionSeconds: Int64 = 600

  private var identifier: String?
  private var task: BGTask?
  private var ticks: Timer?
  private var short = UIBackgroundTaskIdentifier.invalid

  /** Start with the app in front. `stopped` runs when iOS or the owner ends the task. */
  func start(_ subtitle: String, stopped: @escaping () -> Void) {
    stop()
    // About half a minute, for the time until the long task runs.
    short = UIApplication.shared.beginBackgroundTask { [weak self] in MainActor.assumeIsolated { self?.endShort() } }
    guard #available(iOS 26.0, *), let bundle = Bundle.main.bundleIdentifier else { return }
    // Info.plist permits `<bundle>.dash.*`. Each session registers the name that it submits.
    let name = "\(bundle).dash.\(UUID().uuidString)"
    identifier = name
    let registered = BGTaskScheduler.shared.register(forTaskWithIdentifier: name, using: .main) { [weak self] task in
      MainActor.assumeIsolated {
        guard let self, self.identifier == name, let running = task as? BGContinuedProcessingTask else {
          task.setTaskCompleted(success: false)
          return
        }
        self.task = running
        running.expirationHandler = { [weak self] in
          Task { @MainActor in
            guard let self, self.identifier == name else { return }
            self.stop()
            stopped()
          }
        }
        self.count(running.progress)
      }
    }
    guard registered else { return }
    let request = BGContinuedProcessingTaskRequest(identifier: name, title: Self.title, subtitle: subtitle)
    request.strategy = .fail
    try? BGTaskScheduler.shared.submit(request)
  }

  /** The time of the session that is used up. iOS ends a task that shows no progress. */
  private func count(_ progress: Progress) {
    progress.totalUnitCount = Self.sessionSeconds
    ticks = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { _ in
      if progress.completedUnitCount < progress.totalUnitCount - 1 { progress.completedUnitCount += 1 }
    }
  }

  /** Shows what Dash does now. False when there is nowhere to show it. */
  func show(_ text: String) -> Bool {
    guard #available(iOS 26.0, *), let running = task as? BGContinuedProcessingTask else { return false }
    running.updateTitle(Self.title, subtitle: text)
    return true
  }

  func stop() {
    ticks?.invalidate()
    ticks = nil
    if let identifier, task == nil { BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: identifier) }
    identifier = nil
    task?.setTaskCompleted(success: true)
    task = nil
    endShort()
  }

  private func endShort() {
    if short == .invalid { return }
    UIApplication.shared.endBackgroundTask(short)
    short = .invalid
  }
}
