### Fixed

- A working agent can now read what a field on screen actually holds. Before, a text field came
  back with no value at all, so date entry, date pickers and search boxes were unreachable: the
  agent could click them but never see what they contained.
- A big page is now addressable by name. Before, a page with many fields was cut off before the
  first one, so nothing on it could be clicked; now the fields the agent needs are kept.
- A driver refusal no longer ends the run. The agent is told what was refused and tries again,
  instead of the whole run dying on a window that would not take input.
