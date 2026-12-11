### Fixed

- Dani and Hermes now handle back-to-back queued messages in one follow-up turn, in order. Before,
  each message started a separate turn. Joined servers also need this update.
- When Hermes rejects a message sent to the active turn because the session is busy, the message
  returns to the queue. Before, the rejection could fail the active turn.
