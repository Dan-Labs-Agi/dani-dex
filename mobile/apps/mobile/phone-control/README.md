# Phone control on iOS 27

`PhoneControl.framework` lets the app see the screen of its own iPhone and tap and type in other apps.
It uses the developer services of iOS 27 through a tunnel inside the phone. It is for builds that go
directly to a phone. App Store builds do not have it: the variable `DANI_IOS_PHONE_CONTROL` is not set,
and then the generated project has no part of it.

## Parts

- `Sources/` is the adapter. The class `DDXPhoneControl` implements the contract in
  `modules/dash/ios/PhoneControlling.swift`. The app loads the framework at run time and never links
  it, because the app supports iOS versions before 27.
- `tunnel/` has the sources of the packet tunnel extension. Three files are unchanged copies from
  cell-use, and `build.sh` compares them with the pinned revision.
- `overlay/` has the changes to the cell-use sources: single commands on the connection, the start of an
  app by its bundle identifier, the lock and volume buttons, and `phone-info.rs`, which lists the apps,
  follows the app in front and uses the clipboard.
- `build.sh` gets the pinned sources, checks their hashes, builds the Rust library and writes
  `build/PhoneControl.xcframework`. It needs macOS and Xcode 27.
- `plugins/with-phone-control.js` puts the framework and the extension into the Xcode project.
- `licenses/` goes into the framework, with the licenses of the Rust crates.

## Build

`eas build --platform ios --profile ios-control` is for a phone. It needs a paid Apple team, because
the packet tunnel has the Network Extensions capability. `ios-control-simulator` only shows that the
framework builds and loads: a simulator has no tunnel and no developer services.

`eas-build-pre-install` in `package.json` runs `build.sh` for these two profiles.

The workflow `mobile-ios-simulator.yml` builds the app without an Apple account, with and without the
framework. It runs the Rust tests, loads the framework and opens the app in an iPhone simulator.

## On the phone

1. Connect the iPhone once to Xcode 27 or another tool that installs the developer disk image. This
   prepares the developer services. The issue `prepareServices` says that they are missing; an iOS update
   or a restart can remove them.
2. Turn on Settings > Privacy & Security > Developer Mode and restart.
3. Turn on Wi-Fi, lock the rotation in portrait and turn off any other VPN.
4. In the app, start the connection. Allow the VPN and the local network.
5. Start the pairing. Open Settings > Privacy & Security > Developer Mode, select Dani Dex and enter the
   code that the app shows. The pairing stays in the keychain of this phone.

The phone must stay unlocked and in portrait. iOS stops the screen and the input when it suspends the
app, so the app must keep its own permission to run in the background, such as an audio session.
