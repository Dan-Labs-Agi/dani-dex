import sys
import unittest
from dani_input_tap import Tap, parse_raw_events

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


if __name__ == "__main__":
    unittest.main()
