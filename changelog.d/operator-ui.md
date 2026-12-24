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
  the agent (Plan, Ask, Auto or YOLO) decides what waits for you.

### Changed

- The dark theme is black, and its text is white. Your messages keep the color of the agent, with
  white text.
- Settings, Providers shows Claude and ChatGPT, so you can add an API key there before you connect
  an account.
- After you launch a starter crew, the app opens the channel of the crew.
- A new agent starts in Ask mode, so it asks before it changes files or runs commands. A copy of an agent keeps the mode of the agent that you copied.
- The message box stays open while Dani starts. A message that you send then goes out when Dani is ready.
- When Autopilot is not set up, its answer is a card with a Set up Autopilot button that opens the settings place you need.
- A short request that an agent answers in a few steps no longer gets a second, hidden check. The answer ends sooner.
- Agents have one way to connect apps: the connect card.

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
- A switch next to the message box sets how much an agent asks: Plan, Ask, Auto or YOLO. An agent of
  Dani, Hermes or Claude also asks before it acts when your message tells it to ask first.
- An agent shows your app connections in one card. Connect one app or all of them there. Dani Dex
  opens each sign-in, waits for it, and tells the agent to continue.
- The first setup of Dani shows its real progress. Before, the number did not move during the longest download.
- Autopilot continues a job at the time that it planned.
- Autopilot stops a costly run early and continues in a new run. It waits longer between runs when a job does not move.
- Plan, Ask and Auto check each call when an agent sends many calls together.
- Autopilot finds Dani immediately after the first setup.
- The chat shows rows that have a | between the cells as a table, also when the agent did not write a full Markdown table.
- The Allow and Deny buttons of an approval stay in view when the chat is long or you read older messages.
- An approval no longer shows the text `mcp_unknown {}`. A call that names no tool, or that has text that is not valid JSON, goes back to the agent with the reason.
- In an older chat, an agent that tries the connection tool of the engine is sent to the connect card.
- The chat moves down to an approval when it appears.
- A crew channel no longer asks who must answer when your message starts with the names, as in "Sales and Growth:".
- Dani starts its agents without a wait for each picture in the window.
- The window shows new messages and the state of Dani while a picture in the open chat still loads.
