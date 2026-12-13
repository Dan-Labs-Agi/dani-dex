#!/usr/bin/env python3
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


def focused_window():
    """App (WM_CLASS) and title of the focused top-level window."""
    window_id = run(["xdotool", "getactivewindow"])
    if not window_id:
        return {}
    if run(["xdotool", "getwindowpid", window_id]) == os.environ.get("DANI_INPUT_TAP_OWN_PID"):
        return None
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
    def __init__(self, describe=focused_window, where=pointer, now=time.monotonic):
        self.describe, self.where, self.now = describe, where, now
        self.held = set()
        self.secure = False
        self.last_click = None

    def handle(self, kind, detail):
        """Returns the protocol objects for one raw event."""
        if kind == "key_up":
            self.held.discard(detail)
            return []
        if kind == "key":
            return self.key(detail)
        if kind != "button":
            return []
        if detail in (1, 3):
            click = self.click(detail)
            return [click] if click else []
        if detail in (4, 5):
            context = self.describe()
            return [{"t": "scroll", "dy": SCROLL_STEP if detail == 4 else -SCROLL_STEP, **context}] if context is not None else []
        return []

    def key(self, code):
        if code in MODIFIER_KEYS:
            self.held.add(code)
            return []
        if self.held:
            return []
        if self.describe() is None:
            return []
        if code in NAMED_KEYS:
            return [{"t": "key", "key": NAMED_KEYS[code]}]
        return [{"t": "text", "secure": self.secure}]

    def click(self, button):
        context = self.describe()
        if context is None:
            return None
        point = self.where()
        t = self.now()
        double = False
        if point and self.last_click:
            (lx, ly), lt, lb = self.last_click
            double = lb == button and t - lt <= DOUBLE_CLICK_S and abs(point[0] - lx) + abs(point[1] - ly) <= DOUBLE_CLICK_PX
        self.last_click = (point, t, button) if point and not double else None
        line = {"t": "click", "button": "left" if button == 1 else "right", "double": double}
        if point:
            line["x"], line["y"] = point
        line.update(context)
        if point and atspi_probe is not None:
            found = atspi_probe.element_at(*point)
            self.secure = found.pop("secure", False)
            line.update({key: found[key] for key in ("role", "label") if key in found})
        return line


def main():
    if sys.argv[1:] == ["--active-window"]:
        emit(atspi_probe.active_window() if atspi_probe is not None else None)
        return 0
    session = os.environ.get("XDG_SESSION_TYPE")
    if session == "wayland" or (not session and os.environ.get("WAYLAND_DISPLAY")):
        own_pid = int(os.environ.get("DANI_INPUT_TAP_OWN_PID", "0"))
        if atspi_probe is not None and atspi_probe.listen_wayland(own_pid, emit):
            return 0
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
    stopping = False

    def stop_capture(*_):
        nonlocal stopping
        stopping = True
        child.terminate()

    signal.signal(signal.SIGTERM, stop_capture)
    time.sleep(0.3)
    if stopping:
        child.wait()
        return 0
    if child.poll() is not None:
        emit({"t": "error", "reason": "tap_failed"})
        return 3
    emit({"t": "ready"})
    tap = Tap()
    for kind, detail in parse_raw_events(child.stdout):
        for obj in tap.handle(kind, detail):
            emit(obj)
    child.wait()
    if stopping:
        return 0
    emit({"t": "error", "reason": "tap_disabled"})
    return 4


if __name__ == "__main__":
    sys.exit(main())
