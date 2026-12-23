<div align="center">

<a href="https://dl.dani.danlab.dev/latest.json">
  <img src="docs/assets/readme/hero.webp" width="100%" alt="Dani Dex: your own team of AI agents, on your computer and your phone. Download buttons for Mac, Windows and Android; Linux and iOS coming soon.">
</a>

<br>
<br>

<a href="https://dani.danlab.dev/mac-intel"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/btn-mac-dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/assets/readme/btn-mac-light.png"><img src="docs/assets/readme/btn-mac-light.png" width="210" alt="Download for Mac (Intel)"></picture></a>&nbsp;
<a href="https://dani.danlab.dev/mac-silicon"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/btn-macs-dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/assets/readme/btn-macs-light.png"><img src="docs/assets/readme/btn-macs-light.png" width="210" alt="Download for Mac (Apple silicon, M1 and newer)"></picture></a>&nbsp;
<a href="https://dani.danlab.dev/windows"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/btn-win-dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/assets/readme/btn-win-light.png"><img src="docs/assets/readme/btn-win-light.png" width="210" alt="Download for Windows (installer)"></picture></a>&nbsp;
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/btn-lin-dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/assets/readme/btn-lin-light.png"><img src="docs/assets/readme/btn-lin-light.png" width="210" alt="Linux, coming soon"></picture>

<a href="https://dl.dani.danlab.dev/android/dani-dex-new.apk"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/btn-and-dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/assets/readme/btn-and-light.png"><img src="docs/assets/readme/btn-and-light.png" width="210" alt="Download for Android (APK)"></picture></a>&nbsp;
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/btn-ios-dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/assets/readme/btn-ios-light.png"><img src="docs/assets/readme/btn-ios-light.png" width="210" alt="iOS, coming soon"></picture>

<sub>Not sure which Mac you have? Apple menu > About This Mac: "Chip Apple M..." means [Apple silicon](https://dani.danlab.dev/mac-silicon), "Intel" means [Intel](https://dani.danlab.dev/mac-intel).</sub>

<sub>Also: [Checksums and versions](https://dl.dani.danlab.dev/latest.json) · [All releases](https://github.com/Dan-Labs-Agi/dani-dex/releases)</sub>

</div>

# Dani-Dex

Dani-Dex is a local-first desktop workspace where a team of AI agents works on your own computer.
Agents run Codex, Claude, Grok, OpenCode and other providers, use your files and a browser with
your permission, and hand work to each other. A phone app, a browser extension and shared team
servers connect to the same agents.

<img src="docs/assets/readme/architecture.webp" width="100%" alt="Architecture: the desktop and Android apps send commands to a local server and receive live events. The server runs your agents on your AI logins, asks permission, and talks to the account and update services over HTTPS.">

Downloads and release checksums: <https://dl.dani.danlab.dev/latest.json>.
All releases: <https://github.com/Dan-Labs-Agi/dani-dex/releases>.

## Set up

You need Bun 1.4.2 (`packageManager` in `package.json`) and Node 24 (`.nvmrc`).

```bash
bun install --frozen-lockfile
bun run dev
```

`bun install` also installs the Electron binary and the git hooks. `bun run dev` starts the desktop
app with hot reload (`scripts/dev/dev-services.ts`). `bun run dev:api` starts the account API and
`bun run dev:all` starts everything.

## Everyday commands

| Command | What it does |
| --- | --- |
| `bun run dev` | Run the desktop app in development |
| `bun run build` | Build main, preload and renderer (`electron-vite build`) |
| `bun run test:desktop` | Run the vitest suite (`vitest run`) |
| `bunx vitest run src/backend/agent` | Run the tests under one path |
| `bun run test:api` | Run the account API tests |
| `bun run lint` / `bun run format` | Biome check / Biome check with fixes |
| `bun run typecheck` | Typecheck every workspace |
| `bun run check:migrations` | Verify released migrations are unchanged |
| `bun run check:doc-links` | Verify Markdown links and anchors |
| `bun run check` | The full local gate: desktop checks, API checks, then tests |

CI runs `bun run check:desktop:static` for lint, typecheck, build and preload verification. The
full CI layout is in [ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Where things live

[ARCHITECTURE.md](docs/ARCHITECTURE.md) is the map. In short:

- `src/main`, `src/preload`, `src/renderer`, `src/backend`: the desktop app.
- `packages/*`: shared code (contracts, team client, UI, i18n, logging, and more).
- `apps/*`: the account API, sync Worker, site router, status page, browser extension.
- `cloud/remote/`: the Signal service for WebRTC setup. `docs/`: design notes and runbooks.

Each app and package has its own `README.md`.

## Contribute

Read [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) first. For every pull request, add a note in
`changelog.d/` (see [changelog.d/README.md](changelog.d/README.md)).

**Add a provider.** Add its id in `packages/contracts/src/agent-providers.ts`, wire its driver in
`src/backend/providers/provider-drivers.ts` (ACP-based providers add a flavor in `src/backend/providers/acp/acp-flavor.ts`),
and if it ships a CLI, describe the runtime in `src/main/providers/provider-runtime-descriptors.ts`. The
details and the per-provider notes are in [docs/architecture/providers.md](docs/architecture/providers.md).

**Add an IPC endpoint.** Declare it in `packages/contracts/src/ipc-endpoints.ts`, implement it in
`src/main/ipc/`, expose it in `src/preload/index.ts`, and update the renderer preview mock. The
rules are in `src/main/AGENTS.md`.

## Releases

Notes go in `changelog.d/`. `bun run release:patch|minor|major` prepares the version, and pushing a
`vX.Y.Z` tag starts the release workflow, which builds and publishes macOS, Windows and Linux
together. Installed apps update from `https://dl.dani.danlab.dev/desktop/`. See
[ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/RELEASING.md](docs/RELEASING.md).

## License

PolyForm Noncommercial 1.0.0. See [LICENSE](LICENSE), and [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES) for the
parts that other people wrote.
