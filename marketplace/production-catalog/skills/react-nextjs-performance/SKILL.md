---
name: react-nextjs-performance
description: Profile and optimize React 19 and Next.js 16 App Router routes when fetches run in sequence, client bundles grow, interactions lag, or Core Web Vitals regress.
---

# React and Next.js performance

## Workflow

1. Identify the route, user action, production build flags, cache state, device, and network. Collect a browser trace, request timings, transferred JavaScript, and relevant field percentiles. Separate slow server response, resource load delay, rendering, and interaction work.
2. Draw the request dependency graph. Preserve authorization and true data dependencies. Start independent reads together and use `Promise.all` when the same UI needs all responses. For independent UI panels, start the work early, defer the await to the smallest sensible Server Component, and use a separate Suspense fallback with stable dimensions. Use error boundaries for rejection, not Suspense.
3. Default to Server Components. Put `'use client'` at interaction leaves. Pass minimal serializable props or server-rendered children into a client shell. Keep secrets and server-only imports on the server. Check current Next.js caching and Cache Components settings; never assume an authenticated read is safe to share across users.
4. Inspect the production module graph before changing imports. Prefer public package subpaths where barrels retain large graphs. Measure tree-shaking and side effects instead of assuming named imports are small. Split an infrequently used editor or chart at a client boundary. Do not defer code required to render the first useful screen or dynamically import a Server Component to try to split its client child.
5. Profile the slow interaction. Fix excess work first: localize state, remove effect-driven derived values, and virtualize large lists when warranted. Keep text inputs urgent. Use transitions for interruptible non-urgent updates. Use memoization only when repeat traces show a gain, and account for whether React Compiler is enabled.

## Verification

- [ ] Field p75 by device class: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1. Show sample size and interval. If field data is absent, report lab results as lab results.
- [ ] Compare cold and warm timings on the same route, dataset, throttle and build mode. Show the waterfall or render work that changed and uncompressed vs transferred byte counts.
- [ ] Verify slow, failed, and empty data; unauthorized requests; and keyboard interactions. Check that skeleton replacement does not move the primary action.
- [ ] Record one regression budget and where to measure it again.

See [performance rules](references/performance-rules.md) for streaming and diagnosis.
