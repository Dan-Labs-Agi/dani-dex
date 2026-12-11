### Fixed

- Tool calling now works on the hosted free route. The app's loopback proxy used to rebuild every
  request as `{messages, model}` and drop the tool schema, and the account service's free-chat
  handler only ever answered with text, so a tool call could never leave the app. Both now carry
  the schema, the call and the tool result in both directions, streamed and not.
