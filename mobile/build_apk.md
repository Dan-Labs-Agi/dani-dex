# Build the Android APK

The build runs in Expo's EAS cloud and downloads an installable APK from the current worktree.

## One-time setup

```powershell
bunx eas-cli@latest login
```

Alternatively, set `EXPO_TOKEN` in CI instead of signing in interactively.

## Build the APK

From the repository root:

```powershell
bun run mobile:apk
```

The APK is saved as `artifacts/dani-dex-<commit>.apk`.

To choose another output directory:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build-android-apk.ps1 -OutputDirectory C:\apk-output
```

Uncommitted changes are included in the cloud build. The script warns when the worktree is dirty.
