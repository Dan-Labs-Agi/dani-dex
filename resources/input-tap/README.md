Built by scripts/build-input-tap.sh on macOS. The binary is not committed.

On Linux X11 the input tap uses `xinput` and `xdotool`. On Wayland it uses the session accessibility bus and the AT-SPI Python bindings (`at-spi2-core`, `python3-gi` and `gir1.2-atspi-2.0` on Ubuntu). It does not read hardware input devices.

Wayland recording depends on the accessibility events that the target app sends. It can record focused button presses, toggle changes and text entry when the app reports those events. It does not record typed text, raw keys, pointer coordinates, or scroll gestures on Wayland.
