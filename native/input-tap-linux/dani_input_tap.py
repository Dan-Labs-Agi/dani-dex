#!/usr/bin/env python3
"""dani-input-tap for Linux (X11): a listen-only capture helper for Teach mode.

Prints the same one-JSON-line-per-action protocol as native/input-tap/main.swift.
It never prints typed characters: a key press is only counted. Needs `xinput` and `xdotool`; python3-gi with AT-SPI adds the element role and label.
Wayland sessions are refused: X11 raw input does not see native Wayland windows.
"""
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import time

try:
    import atspi_probe
except ImportError:  # run from another directory
    atspi_probe = None

NAMED_KEYS = {36: "Enter", 104: "Enter", 23: "Tab", 9: "Escape"}
# X keycodes for Control, Alt and Super. A shortcut is not text.
MODIFIER_KEYS = {37, 105, 64, 108, 133, 134}
SCROLL_STEP = 40
DOUBLE_CLICK_S = 0.4
DOUBLE_CLICK_PX = 6
# How often the focused window is re-read while input is arriving. Frequent enough that a click on a window that
# closes itself still has a fresh origin, rare enough to stay out of the way.
LOOK_INTERVAL_S = 0.3


def emit(obj):
    sys.stdout.write(json.dumps(obj, sort_keys=True) + "\n")
    sys.stdout.flush()


def run(args):
    try:
        out = subprocess.run(args, capture_output=True, text=True, timeout=2)
        return out.stdout.strip() if out.returncode == 0 else ""
    except (OSError, subprocess.SubprocessError):
        return ""


def pointer():
    values = dict(
        line.split("=", 1) for line in run(["xdotool", "getmouselocation", "--shell"]).splitlines() if "=" in line
    )
    try:
        return int(values["X"]), int(values["Y"])
    except (KeyError, ValueError):
        return None


def frame_inset(window):
    """How far a window's client area sits inside its frame: the window manager's own left and top extents."""
    extents = run(["xprop", "-id", window, "_NET_FRAME_EXTENTS"])
    match = re.search(r"=\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+)", extents)
    if not match:
        return 0, 0
    left, _right, top, _bottom = (int(value) for value in match.groups())
    return left, top


def window_origin(title):
    """Top-left of a window in the pixels replay clicks in, which start at the frame, not the client area."""
    if not title:
        return None
    window = run(["xdotool", "search", "--name", title])
    if not window:
        return None
    window = window.splitlines()[0]
    geometry = run(["xdotool", "getwindowgeometry", "--shell", window])
    values = dict(line.split("=", 1) for line in geometry.splitlines() if "=" in line)
    try:
        x, y = int(values["X"]), int(values["Y"])
    except (KeyError, ValueError):
        return None
    # xdotool answers with the client area's corner. Replay clicks window-local pixels of the driver's screenshot
    # frame, and that frame starts at the frame corner with the title bar included, so the frame's own inset comes
    # off here. Left on, every recorded click is a title bar's height from where it was made, and lands on whatever
    # sits there instead: a wrong click that looks like a right one.
    left, top = frame_inset(window)
    return x - left, y - top


def focused_window():
    """App (WM_CLASS) and title of the focused top-level window."""
    window_id = run(["xdotool", "getactivewindow"])
    if not window_id:
        return {}
    result = {}
    title = run(["xdotool", "getwindowname", window_id])
    if title:
        result["window"] = title[:200]
    match = re.search(r'=\s*"[^"]*",\s*"([^"]*)"', run(["xprop", "-id", window_id, "WM_CLASS"]))
    if match:
        result["app"] = match.group(1)
    return result


def parse_raw_events(lines):
    """Yields (kind, detail) from `xinput test-xi2 --root`: kind is button, key or key_up, detail the button or keycode."""
    kind = None
    for line in lines:
        header = re.match(r"EVENT type \d+ \(Raw(Button|Key)(Press|Release)\)", line)
        if header:
            kind = ("button" if header.group(1) == "Button" else "key") + ("" if header.group(2) == "Press" else "_up")
            continue
        detail = re.match(r"\s+detail:\s+(\d+)", line)
        if detail and kind:
            yield kind, int(detail.group(1))
            kind = None


class Tap:
    def __init__(self, describe=focused_window, where=pointer, now=time.monotonic, origin_for=window_origin):
        self.describe, self.where, self.now = describe, where, now
        self.origin_for = origin_for
        self.held = set()
        self.secure = False
        self.last_click = None
        # The window that had focus a moment ago. A click that closes its window takes the window with it before the
        # tap can ask which one it was, so the answer is kept here while it is still there to be read.
        self.focused = None
        self.looked_at = None

    def observe(self):
        """Remembers the focused window and where it sits, at most a few times a second."""
        moment = self.now()
        if self.looked_at is not None and moment - self.looked_at < LOOK_INTERVAL_S:
            return
        self.looked_at = moment
        found = self.describe() or {}
        title = found.get("window")
        if not title:
            return
        self.focused = {**found, "origin": self.origin_for(title)}

    def handle(self, kind, detail):
        """Returns the protocol objects for one raw event."""
        if kind == "key_up":
            self.held.discard(detail)
            return []
        self.observe()
        if kind == "key":
            return self.key(detail)
        if kind != "button":
            return []
        if detail in (1, 3):
            clicked = self.click(detail)
            return [clicked] if clicked else []
        if detail in (4, 5):
            return [{"t": "scroll", "dy": SCROLL_STEP if detail == 4 else -SCROLL_STEP}]
        return []

    def key(self, code):
        if code in MODIFIER_KEYS:
            self.held.add(code)
            return []
        if self.held:
            return []
        if code in NAMED_KEYS:
            return [{"t": "key", "key": NAMED_KEYS[code]}]
        return [{"t": "text", "secure": self.secure}]

    def click(self, button):
        point = self.where()
        t = self.now()
        double = False
        if point and self.last_click:
            (lx, ly), lt, lb = self.last_click
            double = lb == button and t - lt <= DOUBLE_CLICK_S and abs(point[0] - lx) + abs(point[1] - ly) <= DOUBLE_CLICK_PX
        self.last_click = (point, t, button) if point and not double else None
        line = {"t": "click", "button": "left" if button == 1 else "right", "double": double}
        # A live read first: it is the window the click just gave focus to. When the click closed its window there is
        # nothing left to read, and the window remembered a moment ago is the one the click was made on.
        live = self.describe() or {}
        if live.get("window"):
            origin = self.origin_for(live["window"])
            line.update(live)
        else:
            remembered = self.focused or {}
            line.update({key: remembered[key] for key in ("app", "window") if key in remembered})
            origin = remembered.get("origin")
        if point and atspi_probe is not None:
            found = atspi_probe.element_at(*point)
            self.secure = found.pop("secure", False)
            line.update(found)
        if point and origin:
            # Replay clicks window-local screenshot pixels. The pointer is read in screen pixels, so the window's
            # own origin is subtracted here, once, at the boundary: a click recorded in one space and replayed in
            # another lands on the wrong control, which is worse than a click with no coordinates at all.
            line["x"], line["y"] = max(0, point[0] - origin[0]), max(0, point[1] - origin[1])
        if "x" not in line and not (line.get("role") or line.get("label")):
            # A step nobody can replay is worse than a recorder that says it missed.
            emit({"t": "error", "reason": "click_without_target"})
            return []
        return line


def main():
    if os.environ.get("XDG_SESSION_TYPE") == "wayland" and not os.environ.get("DANI_TAP_ALLOW_XWAYLAND"):
        emit({"t": "error", "reason": "wayland_unsupported"})
        return 2
    if not os.environ.get("DISPLAY"):
        emit({"t": "error", "reason": "no_display"})
        return 2
    for tool in ("xinput", "xdotool"):
        if not shutil.which(tool):
            emit({"t": "error", "reason": f"{tool}_missing"})
            return 3
    child = subprocess.Popen(
        ["xinput", "test-xi2", "--root"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, bufsize=1
    )
    signal.signal(signal.SIGTERM, lambda *_: (child.terminate(), sys.exit(0)))
    time.sleep(0.3)
    if child.poll() is not None:
        emit({"t": "error", "reason": "tap_failed"})
        return 3
    emit({"t": "ready"})
    tap = Tap()
    # One look before any input arrives: the first click of a session can be the one that closes its window.
    tap.observe()
    for kind, detail in parse_raw_events(child.stdout):
        for obj in tap.handle(kind, detail):
            emit(obj)
    emit({"t": "error", "reason": "tap_disabled"})
    return 4


if __name__ == "__main__":
    sys.exit(main())
