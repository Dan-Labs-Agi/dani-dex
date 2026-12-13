---
name: nextjs-app-router-architecture
description: Design or repair Next.js 16 App Router routes that need Server Components, mutations, Cache Components, streaming layouts, or intercepted and parallel navigation.
---

# Next.js App Router architecture

1. Inspect the installed Next.js minor version, deployment runtime, cache configuration, and route tree. Diagram direct loads, client navigation, access checks, shared layouts, and slot fallbacks. Layouts persist across navigation; do not rely on them for per-request authorization or current search parameters.
2. Keep data reads and permission checks in server-only modules. Use Server Components by default; pass serializable values or server-rendered children to small Client Components. Keep a Route Handler for external HTTP clients, and call data functions directly from Server Components. Keep credentials, ORM objects, and private records out of Client Component props.
3. Treat each Server Action as a callable endpoint. Parse inputs, authenticate and authorize for the target resource, then commit. Return expected form errors as data; let boundary handling catch unexpected failures. Revalidate after commit and redirect outside broad catch blocks. Do not use actions as the default read path.
4. If `cacheComponents` is enabled, design the partial prerendering shell: cache shared data with `use cache`, `cacheLife` and `cacheTag`; isolate request-time work behind Suspense. Read cookies or headers outside cached functions. Never cache private results across viewers. Use `updateTag` in Server Actions when users must immediately see their write; use `revalidateTag(tag, "max")` when stale-while-revalidate is acceptable.
5. Give each independently useful panel a stable skeleton and meaningful failure recovery. Put `notFound()` at the resource check and handle errors with segment boundaries; use a parent boundary for errors in a segment layout. Account for the HTTP status already sent when streamed content changes.
6. Use parallel slots for independent UI and intercepting routes for optional in-context navigation. Ship the canonical standalone page, a `default.tsx` for unmatched slots on reload, and a null match to clear a modal during cross-navigation. Next.js 16 Proxy can redirect cheaply; it is not the resource authorization boundary.

## Verify

- [ ] Read a cold route and soft-navigate to it. Test back, forward, reload, invalid IDs, denied access, empty data and a slow slot.
- [ ] Test two accounts against cached public and private regions, then write and re-read. Separate stale-while-revalidate from immediate read-your-writes.
- [ ] In a production build, inspect streamed HTML, route output and boundary behavior. Confirm a layout failure and a leaf failure recover at different levels.

See [App Router patterns](references/app-router-patterns.md).
