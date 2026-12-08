# Dani CLI Reference

Live sources when anything looks stale: `dani-core --help`, `dani-core <command> --help`,
https://dani-core.dani.com/docs/reference/cli-commands

### Global Flags

```
dani-core [flags] [command]        (no subcommand = interactive chat)

  --version, -V             Show version
  -z, --oneshot PROMPT      One-shot: print ONLY the final response (for scripts/pipes)
  -m MODEL  --provider P    Model/provider override for this invocation
  -t, --toolsets LIST       Comma-separated toolsets for this invocation
  --resume, -r SESSION      Resume session by ID or title
  --continue, -c [NAME]     Resume by name, or most recent session
  --worktree, -w            Isolated git worktree mode (parallel agents)
  --skills, -s SKILL        Preload skills (comma-separate or repeat)
  --profile, -p NAME        Use a named profile
  --yolo                    Skip dangerous command approval
  --tui / --cli             Force the Ink TUI / classic REPL
  --ignore-rules            Skip AGENTS.md/SOUL.md/memory/skill injection
  --safe-mode               Disable ALL customizations (troubleshooting)
  --pass-session-id         Include session ID in system prompt
```

### Chat

```
dani-core chat [flags]
  -q, --query TEXT          Single query, non-interactive
  --image PATH              Attach a local image to a single query
  -Q, --quiet               Suppress banner, spinner, tool previews
  --checkpoints             Enable filesystem checkpoints (/rollback)
  --max-turns N             Cap tool-calling iterations
  --source TAG              Session source tag (default: cli)
```
(plus the global flags above)

### Configuration

```
dani-core setup [section]      Wizard (model|tts|terminal|gateway|tools|agent)
dani-core model                Interactive model/provider picker
dani-core fallback [add|remove|list]  Fallback provider chain
dani-core config [show|edit|get|set|unset|path|env-path|check|migrate]
dani-core login / logout       OAuth sign-in / clear stored auth
dani-core doctor [--fix]       Check dependencies and config
dani-core status [--full]      Component summary (--full: every section)
```

### Tools & Skills

```
dani-core tools [list|enable NAME|disable NAME]   Per-platform toolsets (curses UI with no args)

dani-core skills list|browse|search QUERY|inspect ID
dani-core skills install ID    Hub identifier OR a direct https://…/SKILL.md URL
dani-core skills config        Enable/disable skills per platform
dani-core skills check|update|uninstall|publish PATH
dani-core skills tap add REPO  Add a GitHub repo as a skill source
dani-core bundles              Skill bundles (one /<name> alias loads several skills)
```

### MCP Servers

```
dani-core mcp add NAME (--url or --command) | remove | list | test NAME
dani-core mcp catalog | install NAME     Curated catalog install
dani-core mcp configure NAME             Toggle tool selection
dani-core mcp-serve                      Run Dani as an MCP server (mcp-serve plugin)
```
Details (transport, tool discovery, catalog): `references/native-mcp.md`.

### Gateway (Messaging Platforms)

```
dani-core gateway run|install|start|stop|restart|status|setup
```

20+ platforms: Telegram, Discord, Slack, WhatsApp (Baileys + Business Cloud API), iMessage (Photon — `dani-core photon setup`), Signal, Email, SMS, Matrix, Mattermost, Teams, LINE, SimpleX, ntfy, Google Chat, Home Assistant, DingTalk, Feishu, WeCom, Weixin, API Server, Webhooks. Open WebUI connects via the API Server adapter. Most adapters ship under `plugins/platforms/`.
Docs: https://dani-core.dani.com/docs/user-guide/messaging/

### Sessions

```
dani-core sessions list|browse|rename ID TITLE|delete ID|export OUT|prune|stats
```

### Cron / Webhooks

```
dani-core cron list|create SCHED|edit ID|pause|resume|run ID|remove|status
    Schedules: '30m', 'every 2h', '0 9 * * *', ISO timestamp
dani-core webhook subscribe NAME|list|remove NAME|test NAME
```
Webhook payloads/routes: `references/webhooks.md`.

### Profiles

```
dani-core profile list|create NAME (--clone|--clone-all|--clone-from)|use|show|delete
dani-core profile rename A B | alias NAME | export NAME | import FILE
dani-core profile migrate-identity A B   Retry a completed rename's session/routing identity migration
```

### Credentials & Pools

```
dani-core auth                 Interactive credential manager
dani-core auth add [PROVIDER]  Add OAuth or API-key credential (dani, openai-codex, qwen-oauth, …)
dani-core auth list|remove P IDX|reset PROVIDER|status
```
Multiple credentials per provider form a pool that rotates automatically and skips exhausted keys.

### Other

```
dani-core desktop / gui        Native desktop app
dani-core dashboard            Web admin panel + embedded chat (--stop / --status)
dani-core proxy                OpenAI-compatible local proxy backed by an OAuth provider
dani-core portal               Quick setup / sign in via Dani Portal
dani-core kanban <verb>        Multi-agent work-queue board
dani-core project              Named multi-folder workspaces (see references/projects-and-folders.md)
dani-core skin list|use|set    Switch/tweak skins (see references/themes.md)
dani-core pets <verb>          Pet mascots (see references/petdex.md)
dani-core memory setup|status|off|reset   Memory provider
dani-core secrets bitwarden|onepassword   External secret stores
dani-core moa                  Mixture-of-Agents slots
dani-core hooks / security / backup / import / checkpoints / console
dani-core logs [-f] [errors]   View agent/error logs
dani-core send                 One-off message through a gateway platform
dani-core pairing / plugins / insights / journey / computer-use
dani-core acp                  ACP server (IDE integration)
dani-core completion bash|zsh|fish
dani-core update / uninstall
```

Plugin- and provider-supplied subcommands (e.g. `dani-core photon setup`) only appear once their plugin is installed/active. Importing from OpenClaw, Claude Code, Codex CLI or Cursor (`dani-core import-agent <agent>`, plus the older `dani-core claw migrate|cleanup`) comes from the `agent-importers` plugin; a fresh `dani-core setup` that finds one of those agents offers to install it.

### Where to Find Things

| Looking for... | Location |
|---|---|
| Config options | `dani-core config edit` · [Configuration docs](https://dani-core.dani.com/docs/user-guide/configuration) |
| Tools / toolsets | `dani-core tools list` · [Tools reference](https://dani-core.dani.com/docs/reference/tools-reference) |
| Skills catalog | `dani-core skills browse` · [Skills catalog](https://dani-core.dani.com/docs/reference/skills-catalog) |
| Provider setup | `dani-core model` · [Providers guide](https://dani-core.dani.com/docs/integrations/providers) |
| Env variables | `dani-core config env-path` · [Env vars reference](https://dani-core.dani.com/docs/reference/environment-variables) |
| Gateway logs | `~/.dani-core/logs/gateway.log` (or `dani-core logs`) |
| Sessions | `dani-core sessions browse` (reads state.db) |
