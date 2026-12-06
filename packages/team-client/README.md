# packages/team-client

Shared client for talking to a team server: connection and recovery, WebRTC framing, notifications,
agent tasks, Dynamic Island state and routine schedules. Used by desktop, the browser extension and
mobile. Read [AGENTS.md](AGENTS.md) before editing.

- Entry points: `src/index.ts` and the subpath exports in `package.json` (for example `account-access-token`, `agent-notifications`).
- It speaks the protocol defined in `packages/contracts/src/team-protocol/`.
- Typecheck: `bun run typecheck:team-client`. It has no unit tests of its own; Team API behavior is covered by `bun run test:team-api-routes`.
