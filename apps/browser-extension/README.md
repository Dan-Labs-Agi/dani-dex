# apps/browser-extension

Chrome side panel (Manifest V3, Vite, SolidJS) that chats with the agents of a joined server, the
way the phone app does, and can send X posts to the X agent.

- Entry points: `sidepanel.html` and `src/App.tsx`. `microphone.html` and `offscreen.html` handle dictation.
- Run: `bun run dev:extension` from the repository root, or `bun run --cwd apps/browser-extension dev` for a watch build.
- Build: `bun run --cwd apps/browser-extension build`.
- Typecheck: `bun run typecheck:extension`.
- Release: see [Browser extension](../../docs/RELEASING.md#browser-extension).
- Shared code: `packages/team-client`, `packages/ui`, `packages/brand`, `packages/i18n`.
