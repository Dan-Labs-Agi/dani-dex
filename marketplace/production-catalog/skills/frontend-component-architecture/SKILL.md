---
name: frontend-component-architecture
description: Design or refactor frontend components and state when a feature mixes server data, URL state, interaction state, or multiple UI variants. Use for reusable primitives and resilient async screens.
---

# Frontend component and state architecture

## Workflow

1. List the user-facing states and transitions before writing components. Label each value by owner, lifetime, and reset trigger. Derive display values during render. Do not copy props, query results, or URL filters into local state unless the copy is an intentional draft.
2. Use tested headless primitives for focus, dismissal, selection, and keyboard rules. Wrap them in styled components with named slots and semantic defaults. Use a compound API for coordinated parts such as tabs and panels, not for unrelated components. Keep context scoped to a single root and avoid a shared mutable singleton.
3. Give a component either `value` and `onValueChange` or an initial `defaultValue`. Do not switch modes after mount. Callback values describe intent; in controlled mode the parent decides what takes effect. Keep prop names and HTML form submission semantics predictable.
4. Let the server own persisted data and permissions. Use TanStack Query or the framework cache with stable keys, explicit invalidation, and clear freshness rules. Use typed URL state, such as `nuqs`, for shareable filters and pagination, and local state for transient UI. Use push for meaningful history steps and replace for intermediate edits. Never put private input in a URL.
5. Use optimistic updates only for fast, reversible actions with clear failure recovery. Keep query snapshots or mutation-specific patches, handle overlapping writes, and reconcile with authoritative data. Do not claim success for billing, destructive, or permission-changing actions before confirmation.
6. Render loading, empty, error, partial, offline, and ready states deliberately. Distinguish first load from background refresh. An offline flag is a hint; request failures still need recovery and cached data needs a freshness label.

## Verification

- [ ] Test user input, keyboard navigation, Back/Forward, deep links, and multiple instances of each compound component.
- [ ] Test no data, slow data, failed first load, refresh failure with data, partial data, and offline recovery. Preserve useful content and focus during refresh.
- [ ] Force a rejected optimistic write and two overlapping writes. Check rollback scope, retry, cache reconciliation, and an accessible status message.

See [state and component patterns](references/state-and-component-patterns.md) for owner and state matrices.
