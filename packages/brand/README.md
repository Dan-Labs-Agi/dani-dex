# packages/brand

Logos, provider and platform marks, avatars, chat backdrops and design tokens shared by desktop,
web, extension and mobile.

- Entry points: `src/index.ts`, plus the subpath exports listed in `package.json` (for example `app-logo-shape`, `bloub-avatar`).
- Styles and tokens: `src/tokens.css`, `src/tokens-light.css`, `src/tokens-native.css`, `src/logo.css`.
- No tests of its own. Typecheck: `bun run typecheck:brand`.
