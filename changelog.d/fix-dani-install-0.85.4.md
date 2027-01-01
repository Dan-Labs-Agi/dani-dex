### Fixed

- When Dani could not be set up on this computer, the message above the composer now says why instead
  of "Dani is not installed on this computer yet". A setup that failed used to look the same as one that
  never started.
- An update that waits for a quiet moment no longer waits forever. A message queued behind a usage-limit
  reset, or a run that never finished, used to keep the app from installing any update at all; it now
  restarts after ten minutes and records what it interrupted.
