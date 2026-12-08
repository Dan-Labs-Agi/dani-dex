### Added

- Dani now sets itself up: dani-dex installs Hermes for Dani at start, on macOS, Linux and Windows. You do not need a terminal. The Dani row shows the progress.
- Dani Auto now uses free models of the Kilo gateway, with two fallback models when the first is not available. Free models can use your chats for training.

### Changed

- Dani keeps its Hermes, memories and sessions in the dani-dex data folder. It does not read or change your own Hermes folder (`~/.hermes`), and it does not put a `hermes` command on your PATH.
- The Hermes provider can use the Hermes that dani-dex installed when you have none of your own. Your own Hermes, also an older one, stays first.

### Fixed

- A custom provider on the Hermes harness now reaches Hermes. Before, only Dani got its endpoint.
- Dani's error messages now name Dani, not Hermes or Nous Portal.
- Routine Hermes log lines from Dani no longer show as provider errors.
- Dani restarts when the agent environment changes, and uses its own web search only once.
- Hermes agents no longer write over the Hermes agent settings that you set in your own Hermes config.
- Old Hermes config folders that dani-dex made, with their API keys, are removed after 7 days unused.

### Removed

- The `DANI_BYOK_HERMES` switch. Inception, DeepSeek and OpenRouter keys run on pi as before.
