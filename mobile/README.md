<p align="center">
  <img src="docs/chief.png" alt="Chief, the Dani Dex mascot" width="180">
</p>

<h1 align="center">Dani Dex for Android</h1>

<p align="center">Your agents, anywhere. Connect to Dani Dex on your computer and follow your agents from your phone.</p>

<p align="center">
  <a href="https://dl.dani.danlab.dev/android/dani-dex.apk"><b>Download the APK</b></a>
  (arm64, about 134 MB)
</p>

## Install

1. Open the download link above on your Android phone.
2. Allow installs from your browser if Android asks.
3. Open the APK and tap Install. A new build installs over the old one.

## Sign in and connect

1. Open Dani Dex and tap **Continue with email**. Leave the invite field empty unless you were sent one.
2. Tap **Send code**, then type the 8 character code from your inbox. Check Spam if it is missing.
3. To use a desktop host, run Dani Dex on your computer and tap **Scan QR code** on the first screen. The QR code is in the desktop app.

## What is in this repository

- `apps/mobile`: the Expo and React Native app.
- `apps/mobile-updates`: the over-the-air update server.
- `packages`: shared packages the app uses.

## Build it yourself

You need Node.js 24 and Bun 1.4.2 (the version in `package.json`).

```sh
bun install --frozen-lockfile
bun run mobile          # start the dev server
bun run mobile:android  # run on a connected Android device or emulator
bun run mobile:lint
bun run typecheck:mobile
```

Native `android/` and `ios/` folders are generated, so they are not committed.
The CI workflow **Android APK direct** builds a release APK on every manual run and attaches it as an artifact.

More detail for contributors is in [apps/mobile/README.md](apps/mobile/README.md).

## Release notes

See [apps/mobile/CHANGELOG.md](apps/mobile/CHANGELOG.md).
