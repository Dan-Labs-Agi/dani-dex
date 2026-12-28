### Changed

- A working agent no longer treats access as permission. Having the account, the file or the tool
  is not the same as being allowed to use it, and the agent now says so in its own instructions.
- When a step is refused for safety, the agent stops there. It no longer tries another tool or
  model, hands the step to someone else, or splits it up to get around the refusal.
- A blocker that changes the outcome is now reported even when the user cannot fix it, instead of
  being held back until it becomes the user's problem.
