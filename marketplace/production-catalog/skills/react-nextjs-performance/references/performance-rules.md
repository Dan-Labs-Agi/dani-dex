# Performance rules

Start independent work after the required permission check. Within a panel, join reads only when both are required for its output. If a panel can recover independently, give it a separate error boundary or route segment.

```tsx
import { Suspense } from "react";

export default async function OverviewPage() {
  const viewer = await requireViewer();
  return (
    <>
      <h1>Overview</h1>
      <Suspense fallback={<SummarySkeleton />}>
        <Summary accountId={viewer.accountId} />
      </Suspense>
      <Suspense fallback={<ActivitySkeleton />}>
        <Activity accountId={viewer.accountId} />
      </Suspense>
    </>
  );
}

async function Summary({ accountId }: { accountId: string }) {
  const [revenue, usage] = await Promise.all([getRevenue(accountId), getUsage(accountId)]);
  return <SummaryCards revenue={revenue} usage={usage} />;
}

async function Activity({ accountId }: { accountId: string }) {
  const events = await getActivity(accountId);
  return <ActivityList events={events} />;
}
```

For deferred work that must start in a parent, pass the pending promise to the consuming Server Component and await it under the boundary, not in the parent. Make the owner responsible for rejected work even when rendering aborts. Use `next/dynamic` at module scope inside a Client Component for a client-only optional control; use `ssr: false` only if that control cannot render on the server and a fallback preserves its space.

| Symptom | Evidence | First change to try |
| --- | --- | --- |
| High LCP with high TTFB | Server Timing, cold and warm requests | Remove redundant server reads; check caching eligibility |
| High LCP after fast TTFB | LCP element, request start, render delay | Discover the main asset in HTML, set dimensions and responsive sizing, do not lazy-load it |
| High INP | Event timing: input delay, processing, presentation | Split long work, reduce rerenders, defer secondary output |
| High CLS | Layout shift cluster and affected nodes | Set image aspect ratio; match skeleton and rendered element dimensions |
| Large client route | Production bundle import chain and transfer bytes | Move server work out of client graph; load optional UI on demand |

- [ ] For Next.js 16.1+ with Turbopack, inspect `next experimental-analyze`; for Webpack, use the configured bundle analyzer. Compare initial and lazy chunks.
- [ ] In Chrome Performance, record the navigation and representative interactions. Use React DevTools Profiler or React performance tracks in the build that supports them to isolate commits, then time the actual experience in production mode.
- [ ] Use lab traces for diagnosis and field RUM or CrUX for p75; do not relabel Lighthouse Total Blocking Time as INP.

Further reading: [Next.js data fetching](https://nextjs.org/docs/app/getting-started/fetching-data), [Next.js bundling](https://nextjs.org/docs/app/guides/package-bundling), [React performance tracks](https://react.dev/reference/dev-tools/react-performance-tracks), [Chrome Web Vitals library](https://github.com/GoogleChrome/web-vitals).
