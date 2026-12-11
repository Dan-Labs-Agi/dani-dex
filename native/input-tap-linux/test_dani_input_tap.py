import sys
import unittest
from dani_input_tap import Tap, parse_raw_events
from atspi_probe import WaylandTap

SAMPLE = """EVENT type 15 (RawButtonPress)
    device: 2 (2)
    detail: 1
EVENT type 16 (RawButtonRelease)
    detail: 1
EVENT type 13 (RawKeyPress)
    device: 3 (3)
    detail: 37
EVENT type 13 (RawKeyPress)
    detail: 54
EVENT type 14 (RawKeyRelease)
    detail: 54
EVENT type 14 (RawKeyRelease)
    detail: 37
""".splitlines()


def tap():
    clock = iter(range(0, 100))
    return Tap(describe=lambda: {"app": "gedit", "window": "Untitled"}, where=lambda: (5, 6), now=lambda: next(clock) / 100)


class TapTest(unittest.TestCase):
    def test_parses_press_and_release(self):
        self.assertEqual(list(parse_raw_events(SAMPLE)), [("button", 1), ("button_up", 1), ("key", 37), ("key", 54), ("key_up", 54), ("key_up", 37)])

    def test_click_carries_window_and_double_click(self):
        t = tap()
        first = t.handle("button", 1)[0]
        second = t.handle("button", 1)[0]
        self.assertEqual((first["double"], second["double"]), (False, True))
        self.assertEqual((first["app"], first["window"], first["x"]), ("gedit", "Untitled", 5))

    def test_shortcuts_are_not_text_and_text_has_no_characters(self):
        t = tap()
        self.assertEqual(t.handle("key", 37), [])
        self.assertEqual(t.handle("key", 54), [])
        t.handle("key_up", 54)
        t.handle("key_up", 37)
        out = t.handle("key", 54)
        self.assertEqual(out, [{"t": "text", "secure": False}])

    def test_typing_after_a_password_click_is_secure(self):
        import dani_input_tap

        class Fake:
            @staticmethod
            def element_at(x, y):
                return {"role": "password text", "label": "Password", "secure": True}

        dani_input_tap.atspi_probe = Fake
        try:
            t = tap()
            click = t.handle("button", 1)[0]
            self.assertEqual((click["role"], click["label"]), ("password text", "Password"))
            self.assertEqual(t.handle("key", 54), [{"t": "text", "secure": True}])
        finally:
            dani_input_tap.atspi_probe = None

    def test_button_release_is_not_a_click(self):
        self.assertEqual(tap().handle("button_up", 1), [])

    def test_named_keys_and_scroll(self):
        t = tap()
        self.assertEqual(t.handle("key", 36), [{"t": "key", "key": "Enter"}])
        self.assertEqual(t.handle("button", 5), [{"t": "scroll", "dy": -40, "app": "gedit", "window": "Untitled"}])

    def test_dani_controls_are_not_recorded(self):
        t = Tap(describe=lambda: None, where=lambda: (5, 6))
        self.assertEqual(t.handle("button", 1), [])
        self.assertEqual(t.handle("button", 5), [])
        self.assertEqual(t.handle("key", 36), [])
        self.assertEqual(t.handle("key", 54), [])


class WaylandTapTest(unittest.TestCase):
    def test_fast_dismiss_uses_event_source_even_after_focus_returns_to_dani(self):
        t = [0.0]
        targets = {
            "confirm": {"pid": 42, "app": "Notes", "window": "Confirm", "role": "push button", "label": "OK"},
            "dani": {"pid": 15, "app": "Dani", "window": "Dani", "role": "push button", "label": "Save"},
        }
        tap = WaylandTap(15, describe=targets.__getitem__, now=lambda: t[0], is_focused=lambda _: False)
        tap.handle("object:state-changed:focused", "confirm", 1)
        del targets["confirm"]
        tap.handle("object:state-changed:focused", "dani", 1)
        self.assertEqual(tap.handle("object:state-changed:pressed", "confirm", 1), {
            "t": "click", "button": "left", "app": "Notes", "window": "Confirm", "role": "push button", "label": "OK",
        })
        self.assertIsNone(tap.handle("object:state-changed:pressed", "dani", 1))
        t[0] = 1.0
        self.assertIsNone(tap.handle("object:state-changed:pressed", "confirm", 1))

    def test_records_the_focused_toggle_without_synthesizing_an_action_from_focus(self):
        target = {"pid": 42, "app": "Notes", "window": "Settings", "role": "check box", "label": "Backup"}
        tap = WaylandTap(15, describe=lambda _: target, is_focused=lambda _: False)
        self.assertIsNone(tap.handle("object:state-changed:checked", "background", 1))
        self.assertIsNone(tap.handle("object:state-changed:focused", "backup", 1))
        self.assertEqual(tap.handle("object:state-changed:checked", "backup", 0)["label"], "Backup")

    def test_password_text_event_carries_no_text_value(self):
        target = {"pid": 42, "app": "Notes", "window": "Sign in", "role": "password text", "label": "Password"}
        tap = WaylandTap(15, describe=lambda _: target, is_focused=lambda _: True)
        self.assertEqual(tap.handle("object:text-changed:insert", "password", 1), {
            "t": "text", "secure": True, "app": "Notes", "window": "Sign in", "role": "password text", "label": "Password",
        })


if __name__ == "__main__":
    unittest.main()
