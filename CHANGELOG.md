# Changelog

## [Unreleased]

## [0.85.2] - 2027-01-01

### Changed

- The build ships lean: 244.7 MB compressed against 282.4 MB, with idle memory and cold launch
  unchanged. The package says it is lean, so the app can turn first use on.

### Fixed

- The installer keeps its files under the home the process was given, and requires a per-profile state
  directory, so a second profile cannot adopt the first one's runtime.

## [0.85.1] - 2026-12-31

### Fixed

- Dani Free offers its models again. The free proxy lists them with a `~` in the id
  (`openrouter/~google/gemini-helium-latest`), and the app refused every one as an invalid model id,
  so the free route had nothing to pick and the model it selected never answered. A model id may now
  carry a `~` after its first character.
- A first launch prepares the harness dependency environment as its own run, with no provider-start
  timeout in front of it. It reports progress in the composer, shows a real error if it fails, points
  the build at Homebrew's openssl, and clears an abandoned install lock.

## [0.85.0] - 2026-12-30

### Added

- Each finished agent turn is saved on this computer, with secrets masked, so failures can be studied
  and fixed. The newest 500 turns are kept. Set `DANI_HARNESS_CAPTURE=0` to turn this off.

### Changed

- Ask before an agent saves a skill that it learned. Before, new installations saved it without a
  question. Your own choice in Server settings > Skill learning stays.
- In Automatic, ask before saving a skill from a chat that contains text from a web page, an app,
  another agent, or more than one person.
- Delete the saved record of a turn together with its message, thread, chat or agent.

### Fixed

- Windows: the 0.85.0 installer is built and held, because 17 tests fail in these files on Windows:
  `apps/dani-account/src/signal-hibernation.test.ts`, `apps/dani-account/src/slack.test.ts`,
  `src/backend/agent/skills/skill-router.test.ts` (7 tests), `src/backend/dani-dex-database.test.ts`,
  `src/backend/providers/hermes/hermes-auth-sync.test.ts`,
  `src/backend/providers/hermes/hermes-models.test.ts`,
  `src/backend/providers/hermes/hermes-settings.test.ts`,
  `src/main/computer-use/input-tap-service.test.ts`,
  `src/main/providers/hermes/hermes-harness-patch.test.ts` (3 tests),
  `src/main/providers/provider-runtime-failure-log.test.ts`. Windows users stay on 0.84.2 until they
  pass.
- Ask before a delete command that uses a full path, such as `/bin/rm`, and before Windows commands
  that delete files or stop programs.
- Put only the messages of the paired person in the Telegram inbox. Before, other people in the same
  group could reach the agent.
- The last places that showed the old name now show Dani Dex, including the article pictures.

## [0.84.2] - 2026-12-27

### Changed

- The message box of the Threads page has the same controls as the message box of a chat: add files,
  use a skill, choose the mode, the model and the effort, work in a folder, and connect apps. The
  controls show and change the agent that you pick there. An unsent text stays when you leave the
  page, and each server keeps its own. When you close the Marketplace after "Connect apps", the
  Threads page opens again.
- The foot of the icon rail has two buttons: your account and the server. Settings, Help, Send
  feedback and Sign out are in the account menu, and Marketplace and the usage ring are in the top
  group.
- Autopilot tells you in plain words what to set up.
- The Mac installer window shows the steps to open Dani Dex when macOS says "Not Opened".

### Fixed

- The Mac download page no longer says that Apple notarized the app.

## [0.84.1] - 2026-12-26

### Added

- OpenCode and KiloCode are in the model menu again, with their free models. An agent can use one of
  them directly.
- The card that asks you to share Dani Dex is back. It has X and LinkedIn.

### Changed

- The free Dani model has the name Model 1 again.
- Error messages no longer show codes, such as `auth/http/429/rate_limited` or `HTTP 503`. They say in
  plain words what happened and what to do.
- When you ask for too many sign-in codes, the app shows a calm message and the time to wait.

### Fixed

- The free OpenCode and KiloCode lists no longer show models that stopped.

## [0.84.0] - 2026-12-26

### Added

- One message can put a team of agents on the screen at the same time. When some of the agents have
  Computer Use off, the agent that leads the work asks you on one card. The card names each agent.
  Before, you opened the settings of each agent.

### Fixed

- File sizes no longer show 1024 KB or 1000 KB. They change to the next unit.
- Times in a spreadsheet preview no longer show one second early.
- A step of 59.7 seconds in a trace shows as 1m 0s, not 60s.
- The status page shows 100% only when the uptime is 100%.

## [0.83.0] - 2026-12-26

### Added

- Each agent that uses the computer now has its own cursor, with the name and the color of the
  agent. Two or more agents can work at the same time, and you see which agent acts and where. A
  cursor stays while its agent works and leaves when the agent stops.
- The cursor now also shows where an agent clicks when the agent chooses a button by its number and
  not by a point.

### Changed

- Agents can no longer click, type, scroll or drag in the windows of Dani Dex. An agent that tries
  gets a refusal, so an agent cannot press Allow on an approval card.
- Each agent has its own connection to Computer Use. Codex chats that you started before this update
  restart their session one time.

## [0.82.0] - 2026-12-25

### Added

- The Marketplace shows all Composio apps by category. Search finds an app, and Connect opens its
  sign-in page.
- Settings, Updates has a Beta track. Beta gives you new features before other users get them. The
  default is Stable.
- The first setup asks what you want help with and starts the crew for it. It can also open the
  import of what ChatGPT, Claude, Grok Bot or Instinct knows about you.
- Type `/` at the start of a message to an agent on this computer to choose `/goal`.
- Type `/autopilot` and a job. Autopilot does the job in the background with any app that you
  connected on the Apps page. It keeps its progress when the app or the computer stops. The mode of
  the agent decides what waits for you.
- The mode menu next to the message box has five modes: Plan, Request approval, Approve for me, YOLO
  and Full access. Each has its own icon and one line that says what it does. An agent of a provider
  other than Dani, Hermes or Claude has two modes: Request approval and Full access.
- YOLO is a mode of its own, in yellow. The agent runs commands and changes files without asking,
  and still asks before it acts in a connected app. Full access, in red, bypasses all permissions,
  also in connected apps. Each of the two asks you to confirm.
- Autopilot is part of every installer: Mac, Windows and Linux.
- Each turn in an agent chat has one line above the answer. It shows the current step, the number of
  steps and the time, with a small moving icon for the kind of work. Click the line to see the steps.
- The plan card numbers its steps, shows a timer on the step that runs, and keeps the time of each
  step. When a turn stops or fails, "Continue from here" asks the agent to go on from that step.
- The approval card shows which agent asks, the full command, and how many more requests wait. Deny,
  Always allow and Allow are on the card in the chat, threads, the agent dock and the browser island.
- While an agent works, the message box says if your next message steers the agent or goes next. A
  note that the agent got shows "Given to the agent", and the list of steps shows where it got it.
- An empty chat and a new thread have a row under the message box: a folder menu (pick a folder, add
  a new one, or choose No folder) and Connect apps with the logos of your apps.
- Settings open on a search field and a few task cards that show your current choices. "Changed by
  you" lists the settings that differ from their defaults.
- A small pill in the sidebar shows how many jobs run and how many requests need you. When you come
  back after 30 minutes or more, the card "While you were away" shows what finished, what failed and
  what needs you.
- The sidebar is one list. Its rows are New agent, Marketplace, Threads and More, then your agents.
  The agent that you chose shows its threads below it. The older form with the icon rail is in
  Settings, Appearance.
- More holds Workflows, Schedule, Library, CRM and Providers. Pin a page there to keep it as a row.
- Your name is at the foot of the sidebar. Click it for Settings, Usage, Help, Send feedback and
  Sign out.
- One ring next to your name shows the limit that is nearest to its end. Click the ring to see all
  limits.

### Changed

- The dark theme is black, and its text is white. Your messages keep the color of the agent, with
  white text.
- Settings, Providers shows Claude and ChatGPT, so you can add an API key there before you connect
  an account.
- After you launch a starter crew, the app opens the channel of the crew.
- A new agent starts in Request approval mode, so it asks before it changes files or runs commands. A copy of an agent keeps the mode of the agent that you copied.
- The message box stays open while Dani starts. A message that you send then goes out when Dani is ready.
- When Autopilot is not set up, its answer is a card with a Set up Autopilot button that opens the settings place you need.
- A short request that an agent answers in a few steps no longer gets a second, hidden check. The answer ends sooner.
- Agents have one way to connect apps: the connect card.
- An answer shows while the agent writes it, for Claude and ChatGPT agents. Text that already stands
  in an answer does not change.
- Agent answers are plain text. Only your own messages have a bubble. Menus and dialogs stand out
  from the page, and previews, times and descriptions are quieter.
- Settings and the Marketplace open as a card in the centre of the window. Close the card with
  Escape, its close button or a click outside.
- Usage is an entry of Settings. It starts with all limits and your credits.
- Workflows, Library and CRM are in More now, unless you changed their pins before.
- Credits is hidden in the sidebar for now. Right-click the sidebar and choose Show Credits to bring
  it back. If you are a member of a server and chose "Don't ask again" for credits, the switch that
  turns the question on again is there too.
- The model picker is in the message box, next to the send button.
- App logos come from Composio in the Marketplace, on cards, in workflow steps and under the message
  box. An app that Composio has no logo for shows its own icon.
- The sign-in screens have a new look with the Dani Dex character.
- When you send a message, it moves near the top of the chat and the answer grows under it.
- Empty pages say in plain words what is there and what to do next. The card that asked you to share
  or follow is gone, and the Help menu has no Discord item.
- Scroll bars are thin and rounded on Windows, macOS and Linux.
- A link in an answer shows the site that it opens. An answer with two or more links lists them
  above its text.

### Fixed

- An app sign-in finishes on a slow network. Before, a slow address lookup could stop it after you
  approved it.
- The free model answers your question in the first message of a chat. Before, a long first message
  lost its end, which is where your question is.
- On a Mac, an update that is paused or goes to a part of the users first is no longer offered to
  all users.
- Settings, Providers shows the progress of the Dani download and lets you start it again when it
  stops. The first download step also tries again by itself after a short network failure.
- The sidebar shows the answers to `/goal` as the last message of an agent.
- Some gaps, text sizes and colors that used an undefined design token are correct again, most of
  all on the first screen after sign-in.
- Search shows Ctrl and not the Mac command key on Windows and Linux.
- The model picker shows the Claude and ChatGPT models again. An agent can use the Claude account of this computer.
- The Apps page shows your connected apps at the top.
- The message box shows a slash command in color.
- An agent of Dani, Hermes or Claude also asks before it acts when your message tells it to ask
  first.
- An agent shows your app connections in one card. Connect one app or all of them there. Dani Dex
  opens each sign-in, waits for it, and tells the agent to continue.
- The first setup of Dani shows its real progress. Before, the number did not move during the longest download.
- Autopilot continues a job at the time that it planned.
- Autopilot stops a costly run early and continues in a new run. It waits longer between runs when a job does not move.
- Plan, Request approval and Approve for me check each call when an agent sends many calls together.
- Autopilot finds Dani immediately after the first setup.
- The chat shows rows that have a | between the cells as a table, also when the agent did not write a full Markdown table.
- The Allow and Deny buttons of an approval stay in view when the chat is long or you read older messages.
- An approval no longer shows the text `mcp_unknown {}`. A call that names no tool, or that has text that is not valid JSON, goes back to the agent with the reason.
- In an older chat, an agent that tries the connection tool of the engine is sent to the connect card.
- The chat moves down to an approval when it appears.
- A crew channel no longer asks who must answer when your message starts with the names, as in "Sales and Growth:".
- Dani starts its agents without a wait for each picture in the window.
- The window shows new messages and the state of Dani while a picture in the open chat still loads.
- After an app update, Dani gets the same improvements as a new install. Repair also brings the Dani
  runtime up to date.
- When you stop a Claude agent, the text that you already saw stays in the chat.
- A step that you deny, or a command that ends with an error code, no longer reads as a failed step
  while the agent works.
- Escape on a page no longer closes the new agent form below it.
- The first-run page says when your crew starts on your connected Claude or ChatGPT account and not
  on free models.
- On Linux, Autopilot no longer needs OpenSSL on the computer.
- Connect apps under the message box opens only the list of your apps. It does not start a sign-in.
- A command in an answer is no longer shown as a link to a file.
- The form for a new agent starts on an account that can run an agent.
- The empty Threads page no longer shows sample rows.
- The note that asks for a star no longer shows above a dialog.
- "N connected" counts only the accounts that can run an agent.
- Screen readers get the name of the card for Settings and for the Marketplace.
- The small usage card shows the most used limit of each account, also for accounts with model
  groups and for Cursor plans.

## [0.81.11] - 2026-12-15

### Added

- AgentMail signup now claims the inbox: the app asks for the user's email with its own form cards, sends the 6-digit code and verifies it, so a new inbox can receive mail from other senders.
- An unclaimed or unverified AgentMail inbox says so, and an empty list is never reported as "no messages".
- Creating an agent says why it is waiting when its provider cannot run yet.
- The landing site serves the download paths the outreach mail and the README already use.
- The packaged app carries the pinned prebuilt Hermes manifest, and a provider reload no longer kills a running install.

### Changed

- The SignalRoom hibernates when idle, so idle rooms stop billing duration.
- Money is read as the page printed it, never guessed into another currency.
- The language flags are drawn by the app instead of asking the system for a glyph.
- Context import sends one prompt per source.
- A running Dani/Hermes turn is redirected when a new message arrives in steer mode.

### Fixed

- A message sent into a running turn is answered in that turn instead of being dropped.
- A busy model route retries and falls back to the other pool, and a route answer for a caller that has left is logged rather than lost.
- An installer stage whose process is gone no longer waits forever, and a running stage counts as busy so a reload cannot kill it.
- browser_select verifies custom dropdowns instead of reporting a false success.
- A withdrawn DONE claim counts as withdrawn rather than as a false success.
- The startup preference loads moved out of index.ts, which shortens cold start.

The seven red E2E steps at 0.81.10 were test debt, not product failures. It is worth writing down, because the next person to see a red E2E on this repository should not spend a day deciding whether the product is broken.

- Test debt, ACP instructions once: the test demanded a sentence that 77e53e7f had replaced. It now checks the current wording.
- Test debt, skill router: the test asserted the router note was absent from the turn, which is the opposite of what agent-service does by design. It now checks the note is present exactly when a skill was routed.
- Test debt, turn input: a racy assertion. The product keeps a message sent mid-turn on both paths and answers it in the turn, and the test now accepts either sound outcome.
- Test debt, routine session: the fake agent never reported token usage, so there was never anything to record.
- Test debt, routine failure report and memory review: written against a planner that the fixture sweep retired.
- Test debt, Antigravity steer: the fake provider exited 1, and the two provider fixtures the test installs by name were missing. They are restored.

## [0.81.10] - 2026-12-11

### Added

- Computer use: read a field the way a person does, so a value that is on screen but not in the accessibility text can still be read (#193).
- Seven go-to-market skills in the marketplace catalog (#207).
