# packages/logging

A `Logger` interface with a console and file implementation that redacts secrets before writing.

- Entry point: `src/index.ts`. Identifier helpers are in `src/identifiers.ts`.
- Test: `bun run --cwd packages/logging test`. Typecheck: `bun run typecheck:logging`.
- Used by the desktop app, the scripts in `scripts/` and the Workers.
