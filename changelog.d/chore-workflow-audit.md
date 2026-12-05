### Changed

- Removed two workflows that cannot run usefully: the Linux-only direct build, which the desktop release workflow already covers, and the Android APK build, which has no app source on main. The macOS ZIP size check in the release workflow now compares with the latest published release instead of a release that no longer exists.
