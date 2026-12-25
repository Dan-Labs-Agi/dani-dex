# apps/mobile

This directory does not hold the mobile app. The app is an Expo React Native client in
[`mobile/`](../../mobile/README.md), a separate Bun workspace with its own lockfile.

- `changelog.d/` holds the unreleased release notes of the mobile app. Release tooling reads it
  (`scripts/release/prepare-release.ts`, `scripts/release/release-notes.ts`).
- `mobile/packages/` has its own copies of `contracts`, `team-client`, `brand` and `i18n`. A change to
  `packages/` in this repository does not reach the app until it is copied there.
- The mobile account API calls are served by `apps/auth-api`.
