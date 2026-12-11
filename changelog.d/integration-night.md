### Added

- Choose Dani's model in the picker: Dani Auto, Dani Free and Dani Free Fast are read from the
  endpoint the app writes, so they are listed without anyone adding a provider first.
- Teach a task on this computer: the recording bar captures the steps and hands the agent a request
  to turn them into a skill.
- A per-agent action log and tap feed, so what an agent did is visible step by step.
- Draw the language flags ourselves instead of asking the system for an emoji flag.

### Fixed

- A clean checkout builds again: the untracked `node_modules` link, the missing UI package export and
  the settled query in the provider settings.
- The Teach bar's text keys carry their namespace, so the i18n catalogue type-checks.
- The Team API routes test expects Dani to stand in for an older peer instead of being hidden.
