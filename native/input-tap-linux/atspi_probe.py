import signal
import time

try:
    import gi

    gi.require_version("Atspi", "2.0")
    from gi.repository import Atspi, GLib
except Exception:  # noqa: BLE001 - any import failure means no AT-SPI
    Atspi = None

PASSWORD_ROLES = {"password text"}
WINDOW_ROLES = {"alert", "dialog", "frame", "window"}
PRESS_ROLES = {"push button", "button", "menu item", "link"}
TOGGLE_ROLES = {"check box", "check menu item", "radio button", "radio menu item", "toggle button"}
MAX_DEPTH = 12
FOCUS_HANDOFF_SECONDS = 0.15


def available():
    return Atspi is not None


def _children(node):
    for index in range(node.get_child_count()):
        child = node.get_child_at_index(index)
        if child is not None:
            yield child


def active_window():
    if not available():
        return None
    Atspi.init()
    for app in _children(Atspi.get_desktop(0)):
        for window in _children(app):
            try:
                if window.get_state_set().contains(Atspi.StateType.ACTIVE):
                    return {"pid": window.get_process_id(), "title": _name(window)}
            except GLib.Error:
                continue
    return None


def _target(node):
    app = node.get_application()
    if app is None:
        return None
    for parent in _ancestors(node):
        if _role(parent) in WINDOW_ROLES:
            return {
                "pid": node.get_process_id(),
                "app": _name(app)[:200],
                "window": _name(parent)[:200],
                "role": _role(node),
                "label": _name(node)[:200],
            }
    return None


def _ancestors(node):
    for _ in range(MAX_DEPTH):
        if node is None:
            break
        yield node
        node = node.get_parent()


class WaylandTap:
    def __init__(self, own_pid, describe=_target, now=time.monotonic, is_focused=None):
        self.own_pid = own_pid
        self.describe = describe
        self.now = now
        self.is_focused = is_focused or (lambda node: node.get_state_set().contains(Atspi.StateType.FOCUSED))
        self.focused = None
        self.previous = None

    def _leave_focus(self):
        if self.focused is not None:
            source, target = self.focused
            self.previous = (source, target, self.now() + FOCUS_HANDOFF_SECONDS)
            self.focused = None

    def handle(self, kind, source, detail):
        if kind == "object:state-changed:focused":
            if detail:
                if self.focused is not None and source != self.focused[0]:
                    self._leave_focus()
                self.focused = (source, self.describe(source))
            elif self.focused is not None and source == self.focused[0]:
                self._leave_focus()
            return None

        if self.focused is not None and self.focused[0] == source:
            target = self.focused[1]
        elif self.previous is not None and self.previous[0] == source and self.now() < self.previous[2]:
            target = self.previous[1]
        else:
            target = self.describe(source) if self.is_focused(source) else None
        if not target or target["pid"] == self.own_pid:
            return None
        context = {key: target[key] for key in ("app", "window", "role", "label") if target[key]}
        role = target["role"]
        if kind == "object:text-changed:insert" and detail > 0:
            return {"t": "text", "secure": role in PASSWORD_ROLES, **context}
        if not target["window"] or not target["label"]:
            return None
        if kind == "object:state-changed:checked" and role in TOGGLE_ROLES:
            return {"t": "click", "button": "left", **context}
        if kind == "object:state-changed:pressed" and detail and role in PRESS_ROLES:
            return {"t": "click", "button": "left", **context}
        return None


def listen_wayland(own_pid, emit):
    if not available():
        return False
    Atspi.init()
    if Atspi.get_desktop(0) is None:
        return False
    tap = WaylandTap(own_pid)

    def notify(event):
        try:
            detail = event.detail2 if event.type == "object:text-changed:insert" else event.detail1
            action = tap.handle(event.type, event.source, detail)
            if action is not None:
                emit(action)
        except GLib.Error:
            return

    listener = Atspi.EventListener.new(notify)
    for kind in (
        "object:state-changed:focused", "object:state-changed:pressed",
        "object:state-changed:checked", "object:text-changed:insert",
    ):
        if not listener.register(kind):
            return False

    def quit_capture():
        Atspi.event_quit()
        return GLib.SOURCE_REMOVE

    GLib.unix_signal_add(GLib.PRIORITY_DEFAULT_IDLE, signal.SIGTERM, quit_capture)
    emit({"t": "ready"})
    Atspi.event_main()
    return True


def _name(node):
    try:
        return (node.get_name() or "").strip()
    except Exception:  # noqa: BLE001
        return ""


def _role(node):
    try:
        return node.get_role_name() or ""
    except Exception:  # noqa: BLE001
        return ""


def _contains(node, x, y):
    try:
        extents = node.get_component_iface().get_extents(Atspi.CoordType.SCREEN)
        return extents.x <= x < extents.x + extents.width and extents.y <= y < extents.y + extents.height
    except Exception:  # noqa: BLE001
        return False


def element_at(x, y):
    """The deepest named element at a screen point as {role, label, app, window}, or {}."""
    if Atspi is None:
        return {}
    try:
        desktop = Atspi.get_desktop(0)
        for i in range(desktop.get_child_count()):
            app = desktop.get_child_at_index(i)
            for j in range(app.get_child_count()):
                window = app.get_child_at_index(j)
                if not _contains(window, x, y):
                    continue
                node, best = window, None
                for _ in range(MAX_DEPTH):
                    child = next(
                        (
                            c
                            for c in (node.get_child_at_index(k) for k in range(node.get_child_count()))
                            if c is not None and _contains(c, x, y)
                        ),
                        None,
                    )
                    if child is None:
                        break
                    node = child
                    if _name(node) or _role(node) in PASSWORD_ROLES:
                        best = node
                result = {}
                target = best or node
                if _role(target):
                    result["role"] = _role(target)
                if _name(target):
                    result["label"] = _name(target)[:200]
                if _name(app):
                    result["app"] = _name(app)
                if _name(window):
                    result["window"] = _name(window)[:200]
                result["secure"] = _role(target) in PASSWORD_ROLES
                return result
    except Exception:  # noqa: BLE001
        return {}
    return {}
