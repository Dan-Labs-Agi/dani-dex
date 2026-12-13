// dani-input-tap: a listen-only macOS event tap for Teach mode.
// Prints one JSON line per user action to stdout. It never prints typed characters:
// a key press is only counted, and flagged "secure" when the focused field is a password field.
// Needs the Accessibility permission. Exits with a JSON error line when it is missing.
import ApplicationServices
import Cocoa
import Foundation

setvbuf(stdout, nil, _IOLBF, 0)

func emit(_ object: [String: Any]) {
  guard let data = try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys]),
    let line = String(data: data, encoding: .utf8)
  else { return }
  print(line)
}

func attribute(_ element: AXUIElement, _ name: String) -> String? {
  var value: CFTypeRef?
  guard AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success else { return nil }
  if let text = value as? String, !text.isEmpty { return text }
  return nil
}

func element(of name: String, in parent: AXUIElement) -> AXUIElement? {
  var value: CFTypeRef?
  guard AXUIElementCopyAttributeValue(parent, name as CFString, &value) == .success,
    let found = value, CFGetTypeID(found) == AXUIElementGetTypeID()
  else { return nil }
  return (found as! AXUIElement)
}

func describe(_ element: AXUIElement) -> [String: Any] {
  var result: [String: Any] = [:]
  if let role = attribute(element, kAXRoleAttribute as String) { result["role"] = role }
  // The name a person would read: title, then description, then the text of a static label.
  if let label = attribute(element, kAXTitleAttribute as String) ?? attribute(element, kAXDescriptionAttribute as String)
    ?? attribute(element, kAXPlaceholderValueAttribute as String)
  {
    result["label"] = String(label.prefix(200))
  }
  if let subrole = attribute(element, kAXSubroleAttribute as String) { result["subrole"] = subrole }
  var pid: pid_t = 0
  AXUIElementGetPid(element, &pid)
  if let app = NSRunningApplication(processIdentifier: pid)?.localizedName { result["app"] = app }
  if let window = self_window(element), let title = attribute(window, kAXTitleAttribute as String) {
    result["window"] = String(title.prefix(200))
  }
  return result
}

func self_window(_ element: AXUIElement) -> AXUIElement? {
  element(of: kAXWindowAttribute as String, in: element)
}

func focusedIsSecure() -> Bool {
  let system = AXUIElementCreateSystemWide()
  guard let focused = element(of: kAXFocusedUIElementAttribute as String, in: system) else { return false }
  return attribute(focused, kAXSubroleAttribute as String) == (kAXSecureTextFieldSubrole as String)
}

guard AXIsProcessTrusted() else {
  emit(["t": "error", "reason": "accessibility_denied"])
  exit(2)
}

let named: [Int64: String] = [36: "Enter", 76: "Enter", 48: "Tab", 53: "Escape"]
let ownPid = ProcessInfo.processInfo.environment["DANI_INPUT_TAP_OWN_PID"].flatMap { Int32($0) }
let mask: CGEventMask =
  (1 << CGEventType.leftMouseDown.rawValue) | (1 << CGEventType.rightMouseDown.rawValue)
  | (1 << CGEventType.keyDown.rawValue) | (1 << CGEventType.scrollWheel.rawValue)

let callback: CGEventTapCallBack = { _, type, event, _ in
  switch type {
  case .leftMouseDown, .rightMouseDown:
    let point = event.location
    var found: AXUIElement?
    AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(), Float(point.x), Float(point.y), &found)
    if let found, let ownPid {
      var pid: pid_t = 0
      AXUIElementGetPid(found, &pid)
      if pid == ownPid { break }
    }
    var line: [String: Any] = [
      "t": "click", "button": type == .leftMouseDown ? "left" : "right",
      "double": event.getIntegerValueField(.mouseEventClickState) >= 2,
      "x": Int(point.x), "y": Int(point.y),
    ]
    if let found { line.merge(describe(found)) { current, _ in current } }
    emit(line)
  case .keyDown:
    if let ownPid, NSWorkspace.shared.frontmostApplication?.processIdentifier == ownPid { break }
    let flags = event.flags
    if flags.contains(.maskCommand) || flags.contains(.maskControl) { break }
    let code = event.getIntegerValueField(.keyboardEventKeycode)
    if let key = named[code] {
      emit(["t": "key", "key": key])
    } else {
      emit(["t": "text", "secure": focusedIsSecure()])
    }
  case .scrollWheel:
    if let ownPid, NSWorkspace.shared.frontmostApplication?.processIdentifier == ownPid { break }
    emit(["t": "scroll", "dy": event.getIntegerValueField(.scrollWheelEventPointDeltaAxis1)])
  case .tapDisabledByTimeout, .tapDisabledByUserInput:
    emit(["t": "error", "reason": "tap_disabled"])
  default:
    break
  }
  return Unmanaged.passUnretained(event)
}

guard
  let tap = CGEvent.tapCreate(
    tap: .cgSessionEventTap, place: .headInsertEventTap, options: .listenOnly, eventsOfInterest: mask,
    callback: callback, userInfo: nil)
else {
  emit(["t": "error", "reason": "tap_failed"])
  exit(3)
}
let source = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, tap, 0)
CFRunLoopAddSource(CFRunLoopGetCurrent(), source, .commonModes)
CGEvent.tapEnable(tap: tap, enable: true)
signal(SIGTERM) { _ in exit(0) }
emit(["t": "ready"])
CFRunLoopRun()
