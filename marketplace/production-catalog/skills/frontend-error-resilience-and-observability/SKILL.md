---
name: frontend-error-resilience-and-observability
description: Improve frontend failure recovery when rendering crashes, networks are unreliable, telemetry lacks useful signals, or a risky feature needs a kill switch.
---

# Frontend error resilience and observability

1. Identify failure domains: route boot, rendering, data fetch, user event, mutation, background refresh and optional resources. Keep stable navigation and other useful regions when one feature fails. Set recovery ownership before wiring reporters.
2. Place React Error Boundaries around independently recoverable regions; use a root safety net only for failures that leave no usable shell. Give the fallback a clear action and preserve focus. Boundaries do not catch event handler and ordinary asynchronous errors; handle those at the call site. Reset only when restoring working state or retrying the failing dependency.
3. Treat offline indicators as hints, not authoritative status. Show last-known values with age where safe. Retry only transient reads with capped exponential backoff and jitter, respect Retry-After, and cancel when the owner goes away. For writes, retry only with an explicitly replayable contract. Never treat a timeout as proof of failure.
4. Define a telemetry schema with approved fields, release and route templates, bounded fingerprint and correlation ID. Redact before sending. Do not send raw URLs, input values, session identifiers, stack locals, or response bodies. Keep the telemetry path nonblocking, sampled and rate-limited.
5. Measure LCP, INP and CLS with `web-vitals` on supported pages. Track p75 by device class and release, plus sample size. Capture a baseline and check coverage; never treat missing telemetry as healthy. Alert on a defined error or metric budget, not all client exceptions.
6. Give risky features a server-owned kill switch, safe default and an already-tested fallback. Use stable cohort assignment across hydration. A flag is not permission; check authorization regardless. Exercise stale flag and unavailable configuration states.

## Verify

- [ ] Reproduce render, event, fetch and mutation failures separately. Check focus, retained input, independent panels and retry outcome.
- [ ] Test offline, flaky and slow connections plus partial responses. Check abort, allowed retries and ambiguous mutation results.
- [ ] Inspect emitted events for PII, sampling, duplicates and correlation. Verify kill switch, recovery and alert routing before rollout.

See [error boundaries and real-user monitoring](references/error-boundaries-and-rum.md).
