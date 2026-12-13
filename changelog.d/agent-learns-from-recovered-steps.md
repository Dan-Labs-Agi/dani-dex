### Changed

- An agent that learns skills now learns from a fix that worked. When a tool step fails and the next
  step works, the memory review starts at the end of that turn. It does not wait for 20 turns. The
  review marks the step that worked, so a saved skill keeps the fix and the error as a pitfall.
