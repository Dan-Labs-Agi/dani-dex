# The download host

`dl.dani.danlab.dev` serves every public build. This page says which job writes which object, so a
change to one does not silently disagree with the others.

The host is a Cloudflare route in front of the R2 bucket `dani-dex-releases`, account
`a2f714474bf94011597fd5cd1a92b56b`. Unknown paths and the bare root fall through to a catch-all 404.
The root has one Single Redirect rule, `dl root to dani.danlab.dev`, matching the exact URL
`https://dl.dani.danlab.dev/` and answering 301 to `https://dani.danlab.dev/`. Nothing else on the
host is redirected.

## Desktop, macOS, Linux and Windows

`publish-to-r2.yml` runs when a GitHub Release is published, or by hand with a tag. It downloads the
release assets and copies them to `desktop/<basename>`, plus the two stable aliases
`desktop/Dani-Dex-arm64.dmg` and `desktop/Dani-Dex-x64.dmg`, then the `latest*.yml` updater files
with `no-cache`. `scripts/release/publish-feed.py` also writes each desktop artifact and its
`.sha256` sidecar, and merges that platform into `latest.json`. `desktop-release-control.yml` is the
job that runs it.

## Android

`mobile/.github/workflows/android-apk-direct.yml`, step `Publish to the stable download link`, runs on
`main`. It writes four objects in one run, so they cannot disagree:

- `android/dani-dex.apk`, the APK it just built;
- `android/dani-dex.apk.sha256`, the APK's sha256;
- `android/latest.json`, `{"sha","run","built"}`, which the app reads to see whether a newer build
  exists (`mobile/apps/mobile/src/features/app-update/model/direct-update.ts`). `sha` is the commit
  the build was made from and is compared with `EXPO_PUBLIC_BUILD_SHA`;
- the `android` entry of `latest.json`, read-modify-write, so the desktop and Linux entries survive.

A `Verify the download host agrees with the build` step then fetches all four from the public host
and fails the job unless the sidecar, the feed entry and the served APK all hash to the build's
sha256 and `android/latest.json` carries the build's commit.

## latest.json is shared

`latest.json` carries one entry per platform: `windows`, `mac-arm64`, `mac-x64`, `linux`,
`linux-arm64`, `android`. Every writer must read the object, replace only its own platform, and write
it back. A writer that writes a fresh object wholesale deletes every other platform from the feed,
and the landing page and the in-app Update button then offer nothing for them.

## What drifts, and how it did

Any upload that touches only some of a platform's objects. The Android APK served on 27 December was
uploaded by hand on 7 December together with `android/latest.json`; the sidecar and the `latest.json`
entry kept the 25 November values, so the host served a file whose published sha256 and size belonged
to a different build. A careful user who verified the download got a mismatch.

The fix is not to correct the objects by hand again. It is to publish through the step that writes all
of them and verifies the result. If an object ever has to be replaced directly, replace the whole set
in the same pass and re-run the verification.

## Checking it by hand

```sh
curl -sI https://dl.dani.danlab.dev/android/dani-dex.apk | grep -i content-length
curl -s  https://dl.dani.danlab.dev/android/dani-dex.apk.sha256
curl -s  https://dl.dani.danlab.dev/latest.json | jq .platforms.android
curl -s  https://dl.dani.danlab.dev/android/latest.json
curl -sL https://dl.dani.danlab.dev/android/dani-dex.apk | sha256sum
```

The size in the header, the sidecar, `latest.json`, and the hash of the bytes you just downloaded
must all agree. A 200 on its own proves only that the host answered.
