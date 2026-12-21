### Added

- Experimental: `/goal` in an agent's chat gives the work to the Operator when it is ready. Add the
  Composio key in Server settings > Experimental (and an Anthropic key if the app has none). The
  Operator works in the background and reports in the same chat: what it sent and where, its
  questions, and each message that waits for your approval, with the account, recipient, subject
  and exact text. Reply `yes #<goal>` or `no #<goal>` to an approval and `answer #<goal> <text>` to a
  question; a plain reply works only when that prompt is the last message in the chat. `/goal`
  lists the goals from that chat and the spend, `/goal clear` closes them, and `/goal reset` starts
  a stopped Operator again after `/goal` shows why it stopped. Only the owner on this computer can
  use it. When the Operator is not ready, `/goal` works as before and a note says what is missing.
