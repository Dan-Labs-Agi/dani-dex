### Fixed

- Dani Two no longer reports "could not answer" when the model answers with an action instead of words.
  A tool call is a real answer: the route now returns it to the app, with the empty text alongside it,
  instead of failing the turn as an empty reply.
