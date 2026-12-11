# apps/mobile

This directory does not hold the mobile app. The app is an Expo React Native client that lives in
its own repository, <https://github.com/Dan-Labs-Agi/Dani-mobile>.

- `changelog.d/` holds the unreleased release notes of the mobile app. Release tooling reads it
  (`scripts/release/prepare-release.ts`, `scripts/release/release-notes.ts`).
- Mobile uses `packages/contracts`, `packages/team-client`, `packages/brand` and `packages/i18n` from this repository.
- The mobile account API calls are served by `apps/auth-api`.
