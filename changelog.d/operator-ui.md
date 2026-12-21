### Added

- Experimental: `/autopilot <job>` in an agent's chat hands a long job to Autopilot, which works in
  the background on this computer and reports in the same chat: what it sent and where, its
  questions, and each message that waits for your approval, with the account, recipient, subject
  and exact text. Reply `yes #<job>` or `no #<job>` to an approval and `answer #<job> <text>` to a
  question; a plain reply works only when that prompt is the last message in the chat.
  `/autopilot` lists the jobs from that chat, the last check and the spend; `/autopilot stop <job>`
  closes one job, `/autopilot clear` closes them all, and `/autopilot reset` starts a stopped
  Autopilot again after `/autopilot` shows why it stopped. Only the owner on this computer can use
  it, and the computer stays awake while a job is open. `/goal` is unchanged.
