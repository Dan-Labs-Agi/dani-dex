# apps/status

The public status page (Vite, SolidJS) and the scripts that the `status-page.yml` workflow runs.

- Entry points: `src/main.tsx` and `src/StatusPage.tsx` for the page, `scripts/update.ts` (record check results) and `scripts/notify.ts` (send status webhooks).
- Develop: `bun run --cwd apps/status dev`.
- Build: `bun run status:build`. Smoke test: `bun run status:smoke`.
- Typecheck: `bun run typecheck:status`.
- Webhook behavior: [docs/status-webhooks.md](../../docs/status-webhooks.md).
