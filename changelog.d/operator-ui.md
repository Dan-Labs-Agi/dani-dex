### Added

- Experimental: `/goal` in an agent's chat can give the work to the Operator. Turn it on in Server
  settings > Experimental and add the Composio key (and an Anthropic key if the app has none). The
  Operator works in the background and reports in the same chat: what it sent and where, its
  questions, and each message that waits for your approval, with the exact text. Reply yes or no to
  an approval, or type your answer to a question. `/goal` lists the goals from that chat and the
  spend; `/goal clear` closes them. When the Operator is off, `/goal` works as before.
