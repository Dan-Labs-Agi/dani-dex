# Dash and the glasses on iOS

Reference: [JuanQuenga/skydive-ios](https://github.com/JuanQuenga/skydive-ios) (Apache-2.0, seen at
commit `1045601`, 2026-12-18), which builds on [cell-use](https://github.com/Raynan00/cell-use).
Nothing from it is in this app yet, and it has not been built or tried here.

## Dash controlling the phone: To do integration

The reference controls other apps on the iPhone itself. It takes screenshots and sends taps, swipes
and typing through Apple's developer services, reached over a local VPN tunnel.

What it needs, which limits who can use it:

- A physical iPhone on iOS 27, with Developer Mode on, paired with the app, and prepared for
  developer services from a computer.
- A paid Apple Developer team with the Network Extensions capability (a packet tunnel extension).
- A Mac with Xcode 27 to build. Its Swift and Rust runtime targets iOS 27, while this app targets 16.4.
- It relies on developer tooling, so expect App Store review to refuse it. Plan for direct installs.

Work: add the tunnel extension and `CellUse` runtime as an iOS native module for `DaniDexDash`,
give it the screenshot and input calls the TypeScript Dash logic expects, and hide it below iOS 27.
The reference has no UI element reading, so the confirm and payment checks, which read the screen's
elements on Android, need an iOS answer before this ships.

## Vault, widget, quick tile: To do integration

- **Vault:** the reference has no password vault. It depends on phone control, which must type a
  secret without showing it to the model.
- **Widget:** the reference has a Live Activity that shows session status.
- **Quick tile:** the reference has an App Intent that starts a session from Siri, Shortcuts or the
  Action Button (`StartSkydiveIntent.swift`). This part needs no phone control.

## Glasses: To do integration

The reference has nothing for glasses. The iPhone module in `modules/glasses/ios` is this app's own.
Still to do:

- "Hey Dani": needs a wake-word engine on iOS.
- A test on a real iPhone with glasses: pairing, audio quality, background and timers.
