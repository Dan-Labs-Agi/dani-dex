# Error boundaries and RUM

Separate recovery from reporting. This example uses the app's boundary adapter with a reset contract; reset the failed resource before rendering the same subtree again.

```tsx
<RegionErrorBoundary
  resetKey={accountId}
  onError={() => reportFault({ code: "REPORT_RENDER", area: "report", release })}
  fallback={({ reset }) => (
    <section aria-labelledby="report-failure">
      <h2 id="report-failure">Report unavailable</h2>
      <button type="button" onClick={async () => {
        try {
          await discardFailedReportResource();
          reset();
        } catch {
          showRetryFailedStatus();
        }
      }}>Try again</button>
    </section>
  )}
>
  <Report accountId={accountId} />
</RegionErrorBoundary>
```

Make the reset control stable during retry. After recovery, move focus only if the active control was removed. If the route data cache needs an error-reset handshake, invoke it before retrying the render.

```ts
import { onCLS, onINP, onLCP } from "web-vitals";

export function observeInitialDocument(routeKey: string, release: string) {
  const send = ({ name, value, id }: { name: string; value: number; id: string }) =>
    enqueueMetric({ name, value, metricId: id, routeKey, release });
  onCLS(send);
  onINP(send);
  onLCP(send);
}
```

Register once per document, after the appropriate telemetry policy permits it. Use a safe route key, not the address bar. For soft navigation attribution, do not automatically assign document metrics to the route that happens to be active when reported.

| Failure | Retry | UI |
| --- | --- | --- |
| Transient read or 503 | Capped, jittered; consider Retry-After | Keep safe stale data with a status |
| Request canceled | No; start a new request only if needed | Do not show a generic failure |
| Validation or 403 | No blind retry | Show the corrective action or access status |
| Mutation response lost | Check status or use the same idempotency key | Show unknown result, not confirmed failure |
| Optional feature crash | Disable or isolate | Preserve main task with a fallback |

- [ ] Enforce telemetry allowlists at the client and receiver. Inspect example payloads in the network panel and ensure the reporter cannot recursively report its own failure.
- [ ] Document alert ownership, rollout cohort, baseline, fallback and the signal that calls for rollback.

Sources: [React error boundaries](https://react.dev/reference/react/Component#catching-rendering-errors-with-an-error-boundary), [Chrome web-vitals repository](https://github.com/GoogleChrome/web-vitals), [AWS backoff and jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/).
