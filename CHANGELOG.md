# Changelog

## [0.81.11] - 2026-12-15

### Added

- AgentMail signup now claims the inbox: the app asks for the user's email with its own form cards, sends the 6-digit code and verifies it, so a new inbox can receive mail from other senders.
- An unclaimed or unverified AgentMail inbox says so, and an empty list is never reported as "no messages".
- Creating an agent says why it is waiting when its provider cannot run yet.
- The landing site serves the download paths the outreach mail and the README already use.
- The packaged app carries the pinned prebuilt Hermes manifest, and a provider reload no longer kills a running install.

### Changed

- The SignalRoom hibernates when idle, so idle rooms stop billing duration.
- Money is read as the page printed it, never guessed into another currency.
- The language flags are drawn by the app instead of asking the system for a glyph.
- Context import sends one prompt per source.
- A running Dani/Hermes turn is redirected when a new message arrives in steer mode.

### Fixed

- The island is no longer drawn on a Mac display without a notch, where it showed as a strip across the top centre.
- A new crew agent starts on a model the route can serve, so the first message answers instead of failing with model_resolution_failed.
- A turn the harness re-sends in full keeps one copy of the answer instead of storing it twice.
- A provider CLI that cannot be used is logged instead of shown as a failure; a real failure still surfaces.
- An update notice names nothing but Dani, with no provider name and no version.
- A message sent into a running turn is answered in that turn instead of being dropped.
- A busy model route retries and falls back to the other pool, and a route answer for a caller that has left is logged rather than lost.
- An installer stage whose process is gone no longer waits forever, and a running stage counts as busy so a reload cannot kill it.
- browser_select verifies custom dropdowns instead of reporting a false success.
- A withdrawn DONE claim counts as withdrawn rather than as a false success.
- The startup preference loads moved out of index.ts, which shortens cold start.

The seven red E2E steps at 0.81.10 were test debt, not product failures. It is worth writing down, because the next person to see a red E2E on this repository should not spend a day deciding whether the product is broken.

- Test debt, ACP instructions once: the test demanded a sentence that 77e53e7f had replaced. It now checks the current wording.
- Test debt, skill router: the test asserted the router note was absent from the turn, which is the opposite of what agent-service does by design. It now checks the note is present exactly when a skill was routed.
- Test debt, turn input: a racy assertion. The product keeps a message sent mid-turn on both paths and answers it in the turn, and the test now accepts either sound outcome.
- Test debt, routine session: the fake agent never reported token usage, so there was never anything to record.
- Test debt, routine failure report and memory review: written against a planner that the fixture sweep retired.
- Test debt, Antigravity steer: the fake provider exited 1, and the two provider fixtures the test installs by name were missing. They are restored.

## [0.81.10] - 2026-12-11

### Added

- Computer use: read a field the way a person does, so a value that is on screen but not in the accessibility text can still be read (#193).
- Seven go-to-market skills in the marketplace catalog (#207).
