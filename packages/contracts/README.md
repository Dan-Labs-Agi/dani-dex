# packages/contracts

The boundary types of the project: IPC channels and payloads, the Team API wire protocol, limits and
pure validation. Shipped builds implement these, so change them with care. Read
[AGENTS.md](AGENTS.md) before editing.

- IPC channels: `src/ipc-endpoints.ts`. Payload types: `src/ipc-*.ts`. Provider ids: `src/agent-providers.ts`.
- Team API protocol: `src/team-protocol/` (`current.ts` is the capability registry, `v10.ts` the newest protocol).
- Typecheck: `bun run typecheck:contracts`.
- Tests: no unit tests in the package. Protocol checks are scripts: `bun run test:team-legacy-clients`, `bun run test:team-protocol-decoders`, `bun run test:team-protocol-v10`.
