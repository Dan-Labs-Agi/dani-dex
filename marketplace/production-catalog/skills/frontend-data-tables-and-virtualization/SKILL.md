---
name: frontend-data-tables-and-virtualization
description: Build or diagnose large interactive data tables with TanStack Table and Virtual when server filtering, bulk selection, pinning, resizing, keyboard access, or exports must scale.
---

# Data tables and virtualization

1. Define the query contract: stable row ID, filter grammar, permitted sort keys, deterministic final tie-breaker, cursor or offset, and searchable or exportable columns. With TanStack Table v8+, control sorting, filters and pagination for server mode. Do not sort one server page locally and call it global sorting.
2. Normalize URL filters, keep the query key stable, abort obsolete requests, reset pagination when the filter changes, and preserve the table during a background refresh. Distinguish no matching records from no records in the dataset, and show stale data only with an honest status.
3. Separate column definitions from layout preferences. Pin with measured offsets, resize within minimum and maximum widths, provide keyboard access to sizing controls, and persist only allowed, versioned preferences. Use real table markup for read-only tables. Add a grid role only if you implement its focus and editing model.
4. Define selection as stable IDs for loaded or explicit rows, or an authorized server query plus exclusions for “all matching.” Show the scope, count, and filter snapshot before a bulk action. Revalidate permissions on execution and report successes and failures separately.
5. For a 10,000-plus-row browsing task, first bound fetched data, then use `@tanstack/react-virtual` to bound mounted rows when needed. Use stable keys, estimated sizes, measured variable rows, and tuned overscan. Do not remove a focused row without a focus policy; provide paginated or equivalent access to data.
6. Export the current page, selected IDs, or all matching results as explicitly chosen. Use a server job for large exports and make progress, cancel, expiry and failure visible. Encode CSV delimiters and quotes correctly and neutralize spreadsheet formulas according to the export policy. Never export hidden fields merely because they arrived in the response.

## Verify

- [ ] Test slow and out-of-order requests, filtered empty results, deterministic sort ties, failed bulk mutations, and lost access.
- [ ] Scroll with 10,000-plus rows on the target hardware. Measure frame cost, mounted row count, memory and focus while filtering or resizing.
- [ ] Test keyboard, zoom, pinned overlap, reversed sort, CSV escaping, and matching export counts.

See [table and virtualization patterns](references/table-and-virtualization-patterns.md).
