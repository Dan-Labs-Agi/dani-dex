# packages/i18n

Message catalogs and format functions for desktop, shared UI and mobile.

- Entry points: `src/index.ts`, `src/format.ts`, `src/languages.ts`, `src/source.ts`. Catalogs are in `src/messages/`.
- `untranslated.json` lists strings still missing in a language.
- Check catalogs: `bun run i18n:check`. Typecheck: `bun run typecheck:i18n`.
- Workflow for adding strings and languages: [docs/i18n.md](../../docs/i18n.md).
