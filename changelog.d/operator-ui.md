### Added

- Experimental: `/autopilot <job>` in an agent's chat hands a long job to Autopilot, which works in
  the background on this computer and reports in the same chat: its answer, what it sent and where,
  its questions, and each message that waits for your approval. An approval shows the full text and
  the name of the channel or person, with a Send and a Don't send button. You can also reply
  `yes #<job>` or `no #<job>`, and `answer #<job> <text>` to a question; a plain reply works only
  when that prompt is the last message in the chat. `/autopilot` lists the jobs from that chat, the
  last check and the spend; `/autopilot stop <job>` closes one job, `/autopilot clear` closes them
  all, and `/autopilot reset` starts a stopped Autopilot again after `/autopilot` shows why it
  stopped. When Autopilot cannot work, it says why in the chat. Only the owner on this computer can
  use it, and the computer stays awake while a job is open. `/goal` is unchanged.
- Type `/` at the start of a message to an agent on this computer to choose `/autopilot` or `/goal`.

### Changed

- Settings, Providers shows Claude and ChatGPT, so you can add an API key there before you connect
  an account.
- After you launch a starter crew, the app opens the channel of the crew.

### Fixed

- Settings, Providers shows the progress of the Dani download and lets you start it again when it
  stops. The first download step also tries again by itself after a short network failure.
- The sidebar shows the answers to `/goal` and `/autopilot` as the last message of an agent.
- Some gaps, text sizes and colors that used an undefined design token are correct again, most of
  all on the first screen after sign-in.
- Search shows Ctrl and not the Mac command key on Windows and Linux.
