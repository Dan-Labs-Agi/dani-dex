"""AT-SPI lookups for the Linux input tap: the element under a point and whether it is a password field.

Everything here is best effort. When gi or the accessibility bus is missing, every call returns nothing and the
tap falls back to the window and pixel position. Needs python3-gi and gir1.2-atspi-2.0.
"""
try:
    import gi

    gi.require_version("Atspi", "2.0")
    from gi.repository import Atspi
except Exception:  # noqa: BLE001 - any import failure means no AT-SPI
    Atspi = None

PASSWORD_ROLES = {"password text"}
MAX_DEPTH = 12


def available():
    return Atspi is not None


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
