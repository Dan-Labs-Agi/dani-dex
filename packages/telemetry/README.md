# packages/telemetry

Safe error reports, a bounded retry queue, and storage and HTTP adapters for sending them.

- Entry points: `src/index.ts` (shared), `src/browser.ts` (web and renderer), `src/node.ts` (main process and Workers).
- Pieces: `events.ts` (event shapes), `queue.ts` (retry queue), `transport.ts` (HTTP), `install-id.ts`.
- No tests of its own. Typecheck: `bun run typecheck:telemetry`.
- Product analytics rules: [docs/ANALYTICS.md](../../docs/ANALYTICS.md).
