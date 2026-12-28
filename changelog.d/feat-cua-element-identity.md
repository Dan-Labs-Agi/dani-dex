### Fixed

- Computer use now identifies the element it is acting on, so an action lands on the control that was read rather than on whatever moved into its place.
- A click or keystroke that Chromium refuses in the background is retried once in the foreground, and the result says when focus was taken instead of leaving it to be inferred.
- A stale element reference now reports itself as stale rather than as a failed action.
