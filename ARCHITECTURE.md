# Architecture map

This is the map of the repository as it is today: where each piece lives and how the pieces
connect. It names real paths so you can jump straight in. The per-topic design notes live in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/architecture/](docs/architecture/); this file
is the one-page overview that points at them.

Dani-Dex is one Bun workspace (`apps/*`, `packages/*`, `remote/api`). The desktop app is the
repository root itself, not a folder under `apps/`: its `package.json` is also the release metadata
for Electron Builder and GitHub releases.

## The desktop app (repository root)

Electron, three processes plus a backend library. Build config: `electron.vite.config.ts`,
`electron-builder.yml`.

| Path | Role | Entry point |
| --- | --- | --- |
| `src/main/` | Electron lifecycle, windows, trusted IPC, host server, OS adapters, updater. The trust boundary: assume the renderer can be compromised. | `src/main/index.ts` |
| `src/preload/` | Narrow typed bridge from main to the renderer, plus decoders for every payload. | `src/preload/index.ts` |
| `src/renderer/` | SolidJS user interface. | `src/renderer/index.html`, `src/renderer/src/App.tsx` |
| `src/backend/` | Agent runtime, provider clients, event storage, queues, browser host, messaging connectors. Plain TypeScript, imported by main. | `src/backend/agent/agent-service.ts` |

Rules for each area are in the `AGENTS.md` next to the code (`src/main/AGENTS.md`,
`src/preload/AGENTS.md`, `src/renderer/AGENTS.md`, `src/backend/AGENTS.md`).

### How an IPC call travels

1. The channel is declared in `packages/contracts/src/ipc-endpoints.ts`, with payload types in the
   `packages/contracts/src/ipc-*.ts` files.
2. The handler lives in `src/main/ipc/`, one file per domain (for example
   `src/main/ipc/custom-provider-handlers.ts`). Registration goes through
   `src/main/ipc/define-ipc-group.ts`.
3. `src/preload/index.ts` exposes it to the renderer and the `*-decoding.ts` files validate what
   comes back.
4. The renderer calls it from `src/renderer/src/`.

Adding a channel touches all four places in one change. `src/main/AGENTS.md` has the exact rules.

### Harness and provider layer

An "agent" talks to a model through a provider. The provider list, its wire types and its
settings are shared; the adapters and the runtime download logic are separate.

| Concern | Where |
| --- | --- |
| Provider ids, display names, model ids | `packages/contracts/src/agent-providers.ts` (`AGENT_PROVIDERS`) |
| Custom (user-added) providers: wire types | `packages/contracts/src/ipc-custom-providers.ts`, `packages/contracts/src/team-protocol/custom-provider-harness-v1.ts` |
| Custom providers: storage and change events | `src/main/custom-provider-store.ts`, `src/main/custom-provider-changes.ts`, `src/main/providers/custom-agent-store.ts` |
| Custom providers: IPC | `src/main/ipc/custom-provider-handlers.ts`, `src/main/ipc/custom-agent-handlers.ts` |
| Provider drivers (one per provider, chosen at runtime) | `src/backend/providers/provider-drivers.ts` |
| Per-provider clients | `src/backend/providers/claude/claude-client.ts`, `src/backend/providers/grok/grok-client.ts`, `src/backend/providers/pi/pi-client.ts`, `src/backend/agent/codex-*.ts` |
| Agent Client Protocol (ACP) providers and "flavors" | `src/backend/providers/acp/acp-client.ts`, `src/backend/providers/acp/acp-flavor.ts`, `src/backend/acp-flavor-*.ts` |
| Custom endpoints and per-provider accounts | `src/backend/agent/providers/custom-endpoints.ts`, `src/backend/agent/providers/provider-accounts.ts`, `src/backend/agent/providers/provider-account-pool.ts` |
| Provider CLI downloads, checksums, installs, updates | `src/main/providers/provider-runtime-manager.ts`, `src/main/providers/provider-runtime-descriptors.ts`, `src/main/providers/provider-runtime-releases.ts` |
| Blocking a bad upstream CLI version | `provider-runtime-blocklist.json` (read by installed apps) |
| Pinned runtime versions | `native-runtime.lock.json`, `scripts/install-*-runtime.ts`, `scripts/pin-*.ts` |

Design notes: [docs/architecture/providers.md](docs/architecture/providers.md).

### Storage and migrations

There are 161 migration files in three places, each with its own rule:

| Directory | Files | What it migrates |
| --- | --- | --- |
| `src/backend/migrations/` | 67 | The desktop and host local database. Frozen once released. |
| `apps/auth-api/migrations/` | 88 | The account API's Cloudflare D1 database. |
| `apps/dani-account/migrations/` | 6 | The sync Worker's D1 database. |

Released desktop schemas are kept in `src/backend/released-schemas/` and checked by
`bun run check:migrations` (`scripts/checks/check-frozen-migrations.ts`). Never edit a released
migration; add a new one.

## Apps

| App | What it is | Entry |
| --- | --- | --- |
| `apps/auth-api/` | Account API and public web, TanStack Start on a Cloudflare Worker, D1 and R2. Sign-in, memberships, connection tickets, billing. | `apps/auth-api/src/worker-entry.ts`, `apps/auth-api/wrangler.jsonc` |
| `apps/dani-account/` | Cloudflare Worker for Google sign-in and per-user sync in D1. | `apps/dani-account/src/`, `apps/dani-account/wrangler.toml` |
| `apps/site-router/` | Cloudflare Worker that serves hosted sites from private R2 storage. Read-only. | `apps/site-router/src/index.ts` |
| `apps/status/` | Public status page (Vite, SolidJS) and the scripts its workflow runs. | `apps/status/src/main.tsx`, `apps/status/scripts/` |
| `apps/browser-extension/` | Chrome side panel (Manifest V3) that chats with a joined server's agents. | `apps/browser-extension/src/App.tsx` |
| `apps/mobile/` | Holds only the mobile release notes (`apps/mobile/changelog.d/`). The mobile app source is in `mobile/`. | none |
| `apps/slack-app/`, `apps/discord-app/`, `apps/telegram-app/` | App manifests and settings for the chat integrations. No runtime code. | none |

Other top-level directories:

| Path | What it is |
| --- | --- |
| `remote/` | The Signal service (`remote/api/`), coturn, nginx and compose files. Relays WebRTC setup only; chats and files do not pass through it. The `remote/` tree is not part of this repository. |
| `mobile/` | The phone app (Expo React Native, `mobile/apps/mobile/`). A separate Bun workspace with its own lockfile and its own copies of the shared packages; the root install, lint and type checks do not cover it. |
| `gateway/` | A standalone chat-bot gateway with its own installer and tests (`gateway/README.md`). |
| `docker/`, `nix/`, `flake.nix` | Container, hosting and Nix packaging. |
| `marketplace/` | Plugin and bundle catalogs (`plugin-catalog/`, `production-catalog/`). |
| `resources/` | Files shipped inside the app: managed skills, plugin catalog, agent-import data. |
| `vendor/remote-desktop/` | Patches for the pinned remote desktop runtime. |
| `patches/` | Bun patches for third-party dependencies. |
| `scripts/` | Dev, smoke, e2e, release and verification entry points (most `bun run` scripts call these). |
| `tools/` | Biome GritQL rules, UI foundation check, vitest sequencer and setup, type baseline. |
| `config/storybook/` | Storybook config. |

## Packages

Shared code, imported through the workspace. See each package's `README.md`.

| Package | What it holds |
| --- | --- |
| `packages/contracts/` | IPC channels and payload types, the Team API wire protocol (`src/team-protocol/`), limits, pure validation. The cost of a change here is paid by shipped builds. |
| `packages/team-client/` | Team connection, recovery, WebRTC framing, routine schedules. Shared by desktop, extension and mobile. |
| `packages/ui/` | SolidJS components and styles for desktop, web and Storybook. |
| `packages/brand/` | Logos, avatars and design tokens. |
| `packages/i18n/` | Message catalogs and format functions. |
| `packages/logging/` | Logger interface with a redacting console and file implementation. |
| `packages/telemetry/` | Error reports, bounded retry queue, storage and HTTP adapters. |
| `packages/user-errors/` | User-facing error messages and reference codes. |
| `packages/whatsapp/` | WhatsApp client: vendored Baileys, clean-room Signal code, device store. |

Dependency direction (from [docs/architecture/structure.md](docs/architecture/structure.md)):
apps and `src/` depend on packages; packages do not depend on apps. Biome rejects import cycles.

## Release and update flow

1. Each pull request writes its notes in `changelog.d/` (see [changelog.d/README.md](changelog.d/README.md)).
2. `bun run release:patch|minor|major` (`scripts/release/prepare-release.ts`) bumps `package.json`, moves the
   notes into `docs/CHANGELOG.md` and deletes the fragments. Commit it, run
   `bun run release:preflight`, then push an annotated `vX.Y.Z` tag.
3. The tag starts `.github/workflows/release.yml`: validate, then macOS, Windows, Linux and Docker
   builds, then one publish job. All platforms must pass before anything is published.
4. `.github/workflows/publish-to-r2.yml` copies the release assets to the download host
   `https://dl.dani.danlab.dev/desktop/`, which is the update feed in `electron-builder.yml`.
5. `.github/workflows/release-rollout.yml` sets the share of installs that get a release (staged
   rollout, pause, release to all). `.github/workflows/release-health.yml` checks published
   releases every two hours.
6. In the app, the updater is `src/main/updates/update-service.ts` (macOS direct path:
   `src/main/mac-direct-updater.ts`; forced updates: `src/main/required-update.ts`).

Full runbook: [docs/RELEASING.md](docs/RELEASING.md).

## CI layout

Everything is in `.github/workflows/`. The main gate is `ci.yml`. A `detect` job decides which lanes
a pull request needs from the paths it changed; a push to `main` always runs every lane.

| Job | What it covers |
| --- | --- |
| `check` (named `Check`) | knip, image assets, Markdown links, desktop static check (UI foundation, lint, typecheck, build, preload verification), frozen migrations, i18n, type ratchet, agent context budget, minimum app version |
| `browser`, `tests-desktop` | Browser smoke tests and the desktop vitest suite |
| `signal-e2e`, `automation-cli-e2e`, `team-api-routes-e2e`, `reverse-actions-e2e` | End-to-end lanes for the Signal service, automation CLI, Team API and reverse actions |
| `provider-fakes-e2e` | Provider adapters against fake provider CLIs |
| `surfaces` | Mobile, site router, team client and remote consumers of the account API |
| `api` | Account API tests and checks |
| `storybook` | Storybook build |
| `all-checks-pass` | Summary job; fails if any lane failed or was cancelled |
| `deploy-production` | Cloudflare deploy from `main`; off unless the repository variable `CLOUDFLARE_PRODUCTION_DEPLOY` is `true` |

Other workflows: release (`release.yml`, `desktop-release-direct.yml`, `desktop-linux-direct.yml`,
`android-apk-direct.yml`, `release-extension.yml`, `release-regression.yml`,
`release-upgrade-history.yml`, `windows-*-e2e.yml`), scheduled health (`status-page.yml`,
`provider-cli-canary.yml`, `release-health.yml`), policy (`changelog.yml`, `cla.yml`,
`contribution-policy.yml`, `vulnerability-scan.yml`), and preview and screenshots
(`cloudflare-preview.yml`, `ui-screenshots.yml`). The pre-commit hook is `.githooks/pre-commit`.

## Where the other docs are

- Rules for coding agents and humans: `AGENTS.md` files next to the code, and `docs/AGENTS.md`.
- Development in depth: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md), check design:
  [docs/development-checks.md](docs/development-checks.md).
- Terms and identifiers: [docs/glossary.md](docs/glossary.md).
- Contributing: [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md).
