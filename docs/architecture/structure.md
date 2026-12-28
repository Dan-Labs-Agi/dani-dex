# Repository structure

## Workspace map

```text
apps/
  auth-api/          Public web and /app browser entry, accounts, memberships, connection tickets, and billing
  browser-extension/ Chrome side panel (Manifest V3) that chats with the agents of a joined server, as the phone app does, and sends X posts to the X agent
  discord-app/       Developer Portal settings of the dani-dex Discord app (no code)
  mobile/            Expo React Native client for remote team hosts
  mobile-updates/    Cloudflare Worker that gives the mobile app its over-the-air updates from private R2 storage
  site-router/       Cloudflare Worker that serves published sites from private R2 storage
  slack-app/         Slack CLI projects with the dani-dex Slack app manifests (production, development)
  status/            Public status page on GitHub Pages, and the check and webhook scripts of its workflow
  telegram-app/      BotFather settings of the dani-dex Telegram bot (no code)
packages/
  ui/                Shared SolidJS controls and primitive styles for desktop, web, and Storybook
  brand/             Shared logos, avatars, and design tokens
  contracts/         Process and network boundary types, limits, and pure validation
  i18n/              Message catalogs, translate and format functions for desktop, shared UI and mobile
  logging/           ts-log Logger interface plus the redacting console/file implementation
  telemetry/         Safe error reports, bounded retry queue, and local storage/HTTP adapters
  team-client/       Shared team connection, recovery, WebRTC framing, Dynamic Island state, and routine schedules
  user-errors/       Shared user-facing error messages for desktop and mobile
  whatsapp/          WhatsApp client: vendored Baileys without its copyleft parts, clean-room Signal code, device store
cloud/remote/
  api/               Bun Signal service for SDP, ICE, ticket checks, TURN credentials, and the Slack, Discord, Telegram and webhook relays
  scripts/           Bun checks and update commands for Signal and coturn
src/
  backend/           Agent runtime, providers, and persistent services
    agent/           Agent orchestration, with modules grouped by concern
    providers/       Provider drivers and provider-specific adapters
    browser/         Browser host, CDP, and browser tools
    teach/           Workflow capture, replay, and trace storage
    stores/          Persistent agent and workspace state
    migrations/      Frozen migration files; keep their paths and contents unchanged
  main/              Electron lifecycle, trusted IPC, host server, and operating-system adapters
    ipc/             Trusted IPC handlers grouped by contract domain
    agent-cursors/   Named cursors of the agents, from the events of any computer-use engine
    computer-use/    Desktop teaching, native input, and Computer Use services
    providers/       Desktop provider configuration, discovery, and sign-in
    remote-servers/  Joined-server adapters and state
    team-api/        HTTP and WebSocket transport, with routes grouped by domain
  preload/           Narrow typed bridge from Electron main to the renderer
  renderer/          SolidJS user interface
scripts/             Repository commands and proof scripts
  e2e/<domain>/      End-to-end proofs and their domain-specific launchers and fixtures
  build/             Build and package tools
  checks/            Static checks, their tests, and their baselines
  dev/               Worktree, preview, and development commands
  release/           Release preparation, publication, and rollout
  hosting/           Host installation and management tools
  operations/        Service maintenance commands
  benchmarks/        Performance probes
  lib/               Shared script helpers
tools/               Biome GritQL rules, the UI foundation check, the vitest sequencer and setup, and the type baseline
.agents/skills/      Task instructions for coding agents, such as release and smoke checks
```

The desktop application stays at the repository root. Its package metadata is also the release
metadata used by Electron Builder and GitHub releases. Moving it into `apps/desktop` would create a
second version source and add package-signing risk without adding a useful runtime boundary.

`scripts/install-server.sh` stays at its published download URL. Run the other repository commands
through their existing package script names.

## Dependency direction

Dependencies point toward stable boundaries:

```text
renderer ──► @dani-dex/contracts ◄── preload ◄── main ──► backend
                        ▲                             │
                        └──────── auth-api ──────────┘
```

- `packages/contracts` has no Electron, Node.js, SolidJS, provider, or Cloudflare dependency.
- The renderer cannot import `src/main` or `src/backend`.
- The preload bridge contains no business rules. It maps typed calls to IPC channels.
- Electron main validates untrusted IPC input before it calls a service.
- Provider code cannot write UI state. It sends events to `AgentService`, which writes SQLite
  projections before the main process sends changes to the renderer.
- The auth API server cannot import desktop implementation files. Browser-only route composition
  can import renderer UI through the explicit preview and web aliases. These entry points do not
  load Electron, preload, setup, or updater providers.

`noRestrictedImports` overrides in `biome.json` enforce the import rules above: renderer and shared
UI to main, backend, and preload; main, backend, and preload to renderer; contracts to Electron,
SolidJS, provider, Cloudflare, and application code; and the account server to desktop code.
`noNodejsModules` keeps Node.js out of contracts and the team client.

## State ownership

### File names of older installs

A data folder that an earlier release made keeps its file names: `openbot.db` and
`openbot-<name>-v<n>.json`. `dataFilePath` (`src/backend/files/data-file-path.ts`) finds them, and does
not rename them, because the start recovery can put the previous release back. That release reads only
the old names. A new data folder uses `dani-dex.db` and `dani-dex-<name>-v<n>.json`. Always get the path
of a data file from `dataFilePath`. The documentation uses the new names.

The app also accepts `OPENBOT_*` environment variables and gives them the `DANI_DEX_*` name at its start
(`src/main/legacy-environment.ts`). The interface moves its saved settings to the new names one time
(`src/renderer/src/legacy-storage-keys.ts`).

- `dani-dex.db` is the source of truth for dani-dex agents, conversations, queues, reactions,
  attachments, and provider-session bindings.
- `RoutineStore` saves a routine and its webhook trigger in one transaction. `WebhookRouteStore`
  owns route IDs, encrypted secrets, receipts, and route revocations. `RoutineRecords` gives main one
  owner-neutral view of these. Webhook runs use the existing agent and channel queues. Main owns
  signature checks, the secret cipher, and Signal ingress (`HostEventsService`, `WebhookRelay`). D1
  stores route metadata only.
  See [Webhook routines](events.md).
- `MailboxStore` owns attachment records, staged generated attachments, mailbox commits, and the
  file-deletion outbox. `AttachmentFiles` owns draft and transfer files: copying, size limits,
  hashes, manifests, managed-path checks, and cleanup. It does not read or write the database.
  Generated response attachments become visible only after the conversation and mailbox commit
  succeeds. Agent deletion and queue edits record file removals in the mailbox transaction; the
  deletion outbox retries failed removals.
- `src/backend/providers/provider-history.ts` defines the internal fragment reader. Provider adapters own
  pagination and decoding. `provider-history-import.ts` commits normalized message pages without
  deleting messages absent from a page. SQLite stores incomplete turns and import progress.
  ACP replay records without stable dani-dex message IDs remain provider records for handoff and
  recovery. They do not create a second copy of messages already saved by the live turn.
- `ConversationRuntime` keeps active work and a bounded recent cache. Released full-history APIs
  build their responses from SQLite for each request. They do not set the working cache.
- `~/.codex`, `~/.claude`, `~/.grok`, `~/.gemini`, `~/.cursor`, `~/.cline`, `~/.kimi`, `~/.pi`, `~/.devin`, `~/.copilot`, `~/.vibe`, and the OpenCode,
  Muse and Devin XDG folders are provider-owned login and resume state. They are not dani-dex
  conversation storage.
- D1 is the source of truth for central accounts, remote membership, invitations, and logical sessions.
- Stripe is the source of truth for paid plans. D1 `billing_subscriptions` is a copy that the Stripe
  webhook keeps current; see [Billing](servers.md#billing).
- A local team host owns conversations, files, agents, and the local member projection used by Team API.
- `dani-dex-approval-automation-v4.json` holds which agents have Full access: the `autoApprove` half of
  each agent's Permissions level (Workspace only, Ask first, Full access). It also holds the mode of an
  agent in Plan, Auto or YOLO (`modes`); such an agent never has `autoApprove`. dani-dex reads an older
  `-v3`, `-v2` or `-v1` file when no v4 file exists. Turbo mode on in a `-v2` or `-v1` file gives every
  agent Full access. For a downgrade, each save also writes a `-v3` file with values that an older
  dani-dex knows: a YOLO agent is Ask first there. The access of the agent is in the database, so an old
  `-v3` file with the access of today could give Full access that nobody chose. dani-dex marks its
  `-v3` file with `copyOfVersion`, and an older dani-dex does not keep the mark when it saves. So a `-v3`
  file without the mark beside a v4 file is a later choice of the person, and it is used in place of
  the v4 file. It belongs to the computer that runs the agent and never crosses the Team API, whose released
  adapters freeze an approval response to `accept` or `decline`: a remote host that has automation
  on answers its own approvals, so they never reach a client, and a client cannot grant one on a
  remote host's behalf. `AttentionRegistry` reads it at each approval, including hosted-site
  publishing, replacement and deletion. Site validation, ownership checks and activity markers
  still apply. A grant change (`AgentService.notifyAgentsChanged`) or an access change also answers
  the approvals that already wait for an agent that now has Full access
  (`AttentionRegistry.answerGrantedRequests`). The registry also accepts, once, Codex's consent to run
  an MCP tool (`_meta.codex_approval_kind` `mcp_tool_call`, a tool set to ask every time included), and
  saves nothing: "Always allow" stays the user's choice, which Codex keeps per server and tool. A
  Workspace only agent keeps its card; a Computer Use tool does not. dani-dex keeps Codex's `approvalPolicy`
  at `on-request`, because `never` denies MCP tool calls and rejects elicitations. At Ask first
  (`codexApprovalPolicy`) it sends `untrusted`: with no sandbox, `on-request` asks before almost no
  command, and `untrusted` asks before each command and file change. Other questions, MCP
  forms and sign-in requests, and browser takeovers remain interactive.
- `src/backend/agent/goals/tool-gate.ts` decides each tool call of the Dani, Hermes and Claude engines
  from the mode of the agent: Plan, Ask, Auto, YOLO, Full access. Each mode allows all that the mode
  before it allows. YOLO never asks before a command or a file change, and asks before a tool of a
  connected app or of another MCP server exactly where Auto asks. The Hermes engine also has questions
  of its own, and sends them all as commands. In YOLO, `AgentToolGate` answers one only when its text is
  a command or a file write that the gate saw. A question about a command must also offer an answer for
  the whole session: a payment, a spend limit and a form of an MCP server never do, so they stay a
  question for the user. Do not switch on the YOLO setting of the Hermes engine: with it, the engine
  also skips the questions of the gate. On an agent of another engine, a held YOLO works as Auto.
  When `HERMES_HOME` is set on the computer, dani-dex does not write its hook into that Hermes home, so
  the gate sees no call of Dani and Hermes (`toolCallsAreGated`). The status of the two providers then has
  `toolsUngated`, `agentModes` leaves YOLO out, and a held YOLO works as Auto.
- A Workspace only agent can change files in its workspace, the shared folder, and the folders that the
  user added (`AgentSummary.additionalFolders`, in `agent_json`, real paths, at most 32). One function,
  `workspaceWritableRoots`, gives these roots to every provider sandbox, and the agent's developer
  instructions name them. Only the local `agentFolders` IPC endpoints change the list; an agent cannot
  add a folder to itself. Main refuses a disk root, the home folder, and a folder that holds dani-dex data.
  A folder that is not on the disk stays in the list but is not a root. The list is local, like
  `access`: the Team API does not carry it.
- `browser-tabs.json` is the embedded browser's own durable state, outside `dani-dex.db` and outside the
  migration runner. It is versioned in the file (`v1` predates the per-tab `BrowserEnvironment`, `v2`
  carries it) and always rewritten as the current version. A downgrade that finds a newer version keeps
  that file unchanged and saves its tabs in `<file>.v2` (`dani-dex-browser-state-v1.json.v2`)
  (`src/backend/stores/versioned-json-store.ts`). The sidebar layout, the library folders, the browsing steps
  and the memory review cursors use the same rule. A file that no released version can read goes to
  `.corrupt-<time>`.
  Nothing copies it first, so `src/backend/browser/browser-state.ts` re-validates every bound it reads rather
  than trusting it: a tab whose environment fails validation is still returned, without that
  environment, because losing the user's open tab is worse than losing an emulated viewport.
- `~/dani-dex/Shared/Data/agent-data.db` is one SQLite file that holds every table the agents create
  for themselves, outside `dani-dex.db` and outside the migration runner. One file gives the agents
  one namespace and lets them join across each other's tables. Every agent can read and write every
  table; the `openbot_metadata` table records the agent that created each one, and that owner is the
  only agent allowed to drop or alter it. SQLite's own authorizer refuses the other cases, so the
  rule does not depend on reading the model's SQL. The agents own these schemas, so nothing copies
  or migrates them before a release, and a table stays when the agent that made it is deleted. The
  user deletes one from agent settings, which is the only way to remove a table whose owner is gone.
  dani-dex's own schema of the file (the `openbot_metadata` table) has a version in `PRAGMA
  user_version`. A file without one is version 1. The host refuses a file with a newer version, and
  changes nothing in it.
  The guidance the agents read ships as the managed skill `resources/managed-skills/openbot-data`,
  beside site hosting and the skill creator, so the always-on prompt only names the tools.
- Renderer signals and stores are projections for the current screen only. They are not durable
  state, and one concern is one record - a row of parallel signals over its fields lets a screen
  hold states the product does not have.
- The desktop conversation context owns one record per agent inside the keyed server scope.
  Page, read, runtime-message, and removal commands keep its fields together. Other domains cannot
  write its store. Automatic-read retry markers stay above that scope; composer drafts and
  in-flight attachments keep their existing controller lifetime. The conversation view scope
  composes behavior stores. Search requests, highlights, timers, and cleanup belong to the search store.

## Shared UI package

`@dani-dex/ui` owns the existing SolidJS primitives and their primitive stylesheet. Desktop,
web, and Storybook import this workspace directly. It has no dependency on the renderer,
Electron, account sessions, or host connections. Import `@dani-dex/ui/styles.css` after brand
tokens and include the package source in Tailwind scanning. App-specific styles remain in
the application. The desktop TypeScript project includes the package source for CI checks.

The package also owns prop-driven feature UI: the complete sidebar and its scoped interaction
stores, account login, server rail and invitation dialog, message rendering, composer
editor, attachment cards, preview renderers, agent setup, and reusable settings panels. Feature
exports use explicit subpaths such as `@dani-dex/ui/features/sidebar/Sidebar`. Shared display
models live at `@dani-dex/ui/data`. Source files are moved, not copied or re-exported from the
renderer. Tests remain in the renderer test harness and import the package directly.

The browser panel and live canvas also live in this package. Their typed `BrowserViewRuntime`
is required; the renderer supplies the desktop preload adapter or the web host adapter.
Shared sidebar activity and avatar mood functions use caller-supplied state. The conversation
stylesheet is exported as `@dani-dex/ui/features/conversation/conversation.css`; applications
import it in the same cascade position as the former renderer stylesheet. This file is an ordered
manifest of component styles in `features/conversation/styles/`. Preserve import order: later
surface and responsive rules override earlier component rules.

`@dani-dex/ui/features/marketplace/*` renders the Marketplace window: the Agents, Apps and Skills
tabs, and a page for each listing. It reads a typed `MarketplaceModel` and holds no data of its
own. The renderer's `marketplace-controller.ts` builds the model on the injected `MarketplaceCalls`,
and `MarketplaceModal` adds the connect and uninstall dialogs. `ConnectorsProvider` creates the
connector controllers once; a connector's app page shows `ConnectorDetailPanel` from them. Server
settings has no connector section.

`AgentSettingsPanel` owns the form draft, ordered save queue, avatar editor, and model controls.
Its renderer adapter owns persisted width and native memories, routines, skills, and tables,
which it supplies as content slots. `ConversationHeader` owns the header controls; its renderer
adapter owns context reads, capabilities, translations, and action error handling. Both shared
components receive typed props and callbacks. The shared-package Biome override rejects
application imports and direct desktop preload access. Boundary fixtures run with the focused
`scripts/checks/ui-foundation-check.test.ts` test.

The left side of the desktop window has two forms. Settings > Appearance > "Left side of the window"
sets the form, and `layout.tsx` keeps it in local storage (`SIDEBAR_FORM_STORAGE_KEY`, `one` or `rail`).
Without a stored form, the desktop shows `one` and the landing preview shows `rail`. `LayoutProvider iconRail`
always shows `rail`, so the web client and its phone layout keep the icon rail. When another text says
"page rail", it means these buttons in both forms.

- `one`: one sidebar. `PageRail` gives its parts to `Sidebar` (`pageRail`): the pages as rows at the top,
  and the usage rings, the credits, Help and Settings at the foot. The page rows and the list scroll
  together between the search field and the foot. Each chat is one line of 28 px: the avatar, the name, the
  lock and one mark at the end (waits, works, unread, failed or a limit). The role, the last message, its
  time and the state are in the tooltip of the row (`SidebarNameTooltip.tsx`). The pinned chats are rows in
  their own section. Only the chosen agent shows its threads under its row; the other agents show them in
  the hover card. That card has the facts of the row at its top, so such a row shows no tooltip to the
  pointer. The tabs do not show: the filter menu has Unread, Working and the folders. The number of unread
  chats of a folder is on its closed header; the number in the filter menu counts the chats that agree with
  the filter. The styles are in `one-sidebar.css` and `one-sidebar-rows.css`.
- `rail`: the icon rail with the list beside it, the tabs above the list, and rows of 62 px with the role,
  the time and the last message. Marketplace and the usage ring stand in the top group of the rail. The foot has two
  buttons: the account and the server. The account button opens the same menu as the account row of `one`
  (`AccountRow.tsx`), so Settings, Usage, Help, Send feedback and Sign out are there.

Desktop sidebar persistence stays in `sidebar-pins-storage.ts` and `sidebar-sections-storage.ts`.
The main conversation controller, application contexts, and platform adapters stay in the
renderer. Further extraction requires explicit runtime inputs for those dependencies. React
Native uses brand tokens and contracts, not these DOM components.
