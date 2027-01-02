# Dash on iOS

`ios/` has the calls that JavaScript cannot make. `src/features/dash/model/ios-phone.ts` turns them into
the calls of the Android module, so that the rest of Dash and all its safety checks are shared.

## What works where

| Feature | Needs |
| --- | --- |
| Gemini voice, OpenRouter voice, starting from Siri and Shortcuts | iOS 16.4, every build |
| Widget that starts Dash | iOS 17. Before that it only opens the Dash screen |
| Control Center button | iOS 18 |
| "Start Dash in dani-dex" without adding a shortcut first | iOS 26 |
| Phone control, vault, ChatGPT, typed tasks, glasses tasks | iOS 27 and the `ios-control` build, see [phone-control](../../phone-control/README.md) |

`PhoneControl.framework` is loaded at run time. Without it `isSupported` is false and the app hides what
depends on it.

## What iOS cannot tell

Android reads the elements of the screen. iOS only gives pictures, and the module reads their text with
Vision. Each doubt stops Dash or asks the owner:

- **App in front:** the developer services report each app that comes to the front. In a payment app or a
  bank, Dash only leaves. They are recognised by their identifiers (`safety-lists.ts`) and by words in
  their names. Until the first report, and when the service is missing, the app is not known, and only the
  words on the screen tell. Those are checked in every case.
- **Apps to open:** the apps on the phone, without those for payments. When iOS gives no list, a fixed one
  (`ios-apps.ts`).
- **Icons without text:** a tap on one asks the owner, and so does Enter, unless the keyboard says that
  it searches.
- **Password fields:** found by their name or the dots in them. Dash does not type there, and no picture
  of that screen leaves the phone.
- **Screens without text:** count as unreadable, so nothing is sent or touched.
- **Another window:** a part of the picture that changes counts as another screen. An input for an older
  one is refused, and so is every input on a picture older than two seconds.

`PhoneScreen.swift` and `DashPhone.swift` make the last check again in native code.

## Approval and vault

The owner approves from a notification with Allow and Deny, or in the app when it is in front. All input
is refused while a question is open. No answer in 60 seconds is a no, and so is a phone that does not
allow notifications for the app.

The key of the vault is in the Keychain and needs Face ID, Touch ID or the passcode. It opens before a
session starts, for five minutes. Every fill asks the owner first and names the secret, and only native
code opens the value.

## Not possible on iOS

Drawings and cursors of the model on the screen: no app can draw over another one. Unlocking the phone,
and phone control before iOS 27, which has no service for it.

## Text, buttons and clipboard

Printable ASCII on one line is typed with keys. Other scripts, emoji and several lines go through the
clipboard and Command+V. What was on the clipboard comes back after half a second. When that is something
other than text or a picture, such as a file, Dash does not type. A secret of the vault is only typed with
keys, so it is never on the clipboard, and it must be ASCII.

Home, lock and the volume are the buttons of the phone. Command+A only goes out when a field has the cursor.

## Glasses

The iPhone side is in `modules/glasses/ios`. "Hey Dani" runs on the phone, as on Android, but with another
engine: Vosk has no official build for iOS, so `WakeDecoder.swift` uses the keyword spotter of
sherpa-onnx, which `DaniDexSpeech` already puts into the app. The podspec downloads its model (5.4 MB,
Apache-2.0) and checks its hash. The phrases, the decoy names and the limits are in
`src/features/glasses/model/wake-decoder-ios.ts`.

Alarms use AlarmKit from iOS 26. They ring like those of Clock, but iOS does not show them there. The app
must be open for the first one, because iOS asks the owner then. Before iOS 26, Dani offers a reminder.

Still to do: a test on a real iPhone with glasses, for pairing, audio quality, background, timers and
"Hey Dani". The limits for it were only tuned with synthetic voices.
