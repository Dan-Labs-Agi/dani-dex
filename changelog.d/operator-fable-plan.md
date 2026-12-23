### Added

- A script checks different wordings of one instruction with the free Dani models. It keeps a new wording only when the score is clearly better, writes each try to a record, and can go back. It has a limit for calls and for time.
- `docs/end-to-end-checklist.md` lists how to test each main feature on a packaged build.

### Changed

- The free Dani model gets more of the chat, and always your last message.
- Dani uses fewer model requests for each turn. It does not make a separate title request, and its tools and skills are listed one time.
- When the free models reach their limit, Dani tells you in seconds and shows one message, not two.
- The app shows its name as Dani Dex in all texts.
- A starter crew says a short hello and asks one question.

### Fixed

- The first reply of Chief no longer shows three times on a new profile.
- A crew result no longer shows two times in the channel.
- An agent says its own name and role when you ask who it is.
- The check at the end of a goal has no tools, so it cannot change your files.
- A second new agent no longer starts with the name and face of the Chief of Staff.
- A click on the sign-in code starts at the first empty box.
- The desktop recording bar no longer covers the chat list.
- Search finds the newest 100 messages of each channel. Before, it did not find channel messages.
- Dani no longer runs a second, hidden skill review after long turns. It used many free requests and did not follow your Skill learning setting.
- Chats with Dani keep working when the app must use another port for the free model.
- A request to save a task as a skill goes to the skill creator, and agents are told not to change a skill that you installed.
- A second Dani Dex on one computer no longer sends its free requests through the first one and its account.
- The desktop of a hosted server finds its window theme.
- An agent can save a skill with the full path of its folder, and can call a tool by its exact name.
- An agent can use a tool when the model writes the tool name with a dot.
