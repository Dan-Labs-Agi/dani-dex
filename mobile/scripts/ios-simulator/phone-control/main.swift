// Loads PhoneControl.framework as the app does and makes the calls that need no paired phone. It runs
// inside a simulator, which has no tunnel and no developer services: each call must say so, not crash.
import CoreGraphics
import Foundation

func check(_ passed: Bool, _ what: String) {
  print(passed ? "ok: \(what)" : "FAILED: \(what)")
  if !passed { exit(1) }
}

/** Waits for a completion, which comes on the main thread. */
func answer<T>(_ ask: (@escaping (T) -> Void) -> Void) -> T? {
  var found: T?
  ask { found = $0 }
  let end = Date().addingTimeInterval(10)
  while found == nil, Date() < end { RunLoop.main.run(until: Date().addingTimeInterval(0.05)) }
  return found
}

let bundle = Bundle(url: URL(fileURLWithPath: CommandLine.arguments[1]))
check(bundle?.load() == true, "the framework loads")
let type = NSClassFromString("DDXPhoneControl") as? NSObject.Type
check(type != nil, "it has the class that the app looks for")
guard let phone = type?.init() as? PhoneControlling else {
  check(false, "the class has the contract of the app")
  exit(1)
}
check(phone.state == "idle", "it starts idle")
check(phone.frontApp == nil, "the app in front is not known")
check(answer { phone.apps($0) } == .some(.none), "there is no list of apps")
check(answer { phone.tap(x: 0.5, y: 0.5, completion: $0) } == false, "a tap is refused")
check(answer { phone.paste("नमस्ते", completion: $0) } == false, "a paste is refused")
check(answer { phone.key("volumeUp", completion: $0) } == false, "a button is refused")
check(answer { phone.openApp("com.apple.Maps", completion: $0) } == false, "opening an app is refused")
phone.connect()
check(phone.state == "needsAction" && phone.detail == "tunnel", "it asks for the tunnel, which this program lacks")
