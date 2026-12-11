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
    return Tap(
        describe=lambda: {"app": "gedit", "window": "Untitled"},
        where=lambda: (5, 6),
        now=lambda: next(clock) / 100,
        origin_for=lambda title: (0, 0),
    )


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

    def test_a_click_that_closes_its_window_is_still_recorded_in_window_pixels(self):
        # The dialog is gone by the time the click is read, so the window and its origin come from the moment before
        # the press. Screen 838,565 in a window whose frame starts at 723,469 is window pixel 115,96.
        reads = iter([{"app": "zenity", "window": "Dialog"}, {}])
        clock = iter(range(0, 100))
        t = Tap(
            describe=lambda: next(reads),
            where=lambda: (838, 565),
            now=lambda: next(clock) / 100,
            origin_for=lambda title: (723, 469),
        )
        click = t.handle("button", 1)[0]
        self.assertEqual((click["window"], click["app"]), ("Dialog", "zenity"))
        self.assertEqual((click["x"], click["y"]), (115, 96))

    def test_a_click_with_no_window_to_measure_is_not_recorded_as_window_pixels(self):
        # Without a window the screen point is not a window point, and a click that looks recorded but lands
        # somewhere else is worse than a refused one.
        t = Tap(describe=lambda: {}, where=lambda: (838, 565), now=lambda: 0, origin_for=lambda title: (723, 469))
        self.assertEqual(t.handle("button", 1), [])

    def test_named_keys_and_scroll(self):
        t = tap()
        self.assertEqual(t.handle("key", 36), [{"t": "key", "key": "Enter"}])
        self.assertEqual(t.handle("button", 5), [{"t": "scroll", "dy": -40}])


class WindowOriginTest(unittest.TestCase):
    """A recorded click is only replayable if it is recorded in the space replay clicks in."""

    GEOMETRY = "WINDOW=8388616\nX=728\nY=498\nWIDTH=164\nHEIGHT=120\nSCREEN=0"

    def origin_with(self, extents):
        import dani_input_tap

        def fake_run(args):
            if args[0] == "xprop":
                return extents
            if args[0] == "xdotool" and args[1] == "search":
                return "8388616"
            if args[0] == "xdotool":
                return self.GEOMETRY
            return ""

        original = dani_input_tap.run
        dani_input_tap.run = fake_run
        try:
            return dani_input_tap.window_origin("Dialog")
        finally:
            dani_input_tap.run = original

    def test_the_frame_not_the_client_area_starts_the_click_space(self):
        # xdotool answers 728,498 for the client area; the title bar is 5 across and 29 down from the frame corner,
        # and the driver's window-local pixels start at that corner. Recorded from the client corner, the click is
        # 29 px low and lands under the button it was made on.
        self.assertEqual(self.origin_with("_NET_FRAME_EXTENTS(CARDINAL) = 5, 5, 29, 5"), (723, 469))

    def test_without_frame_extents_the_client_corner_is_kept(self):
        self.assertEqual(self.origin_with(""), (728, 498))


if __name__ == "__main__":
    unittest.main()
