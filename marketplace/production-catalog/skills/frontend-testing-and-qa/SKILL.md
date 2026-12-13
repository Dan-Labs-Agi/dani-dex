---
name: frontend-testing-and-qa
description: Build a frontend QA strategy or repair tests when user journeys lack coverage, regressions escape, tests are flaky, or accessibility and visual checks need reliable gates.
---

# Frontend testing and QA

## Workflow

1. List journeys that cost the user time, data, or money if they fail. Cover the valuable transitions and failure branches before counting tests. Use unit tests for pure rules, Vitest with Testing Library for behavior, and Playwright for critical browser journeys.
2. Drive components as users do with roles, accessible names, labels, and user events. Assert visible changes, focus, navigation, or a public network result. Use a stable test ID only when semantic queries cannot distinguish the target. Avoid class selectors, indexes, and implementation state.
3. Mock at the network boundary with MSW for component tests. Use production response shapes. Fail on unhandled calls, reset per-test handlers, and cover delayed, empty, error, and recovered results. Keep a small browser test against real integration boundaries in an isolated environment; do not mock the boundary the test is meant to prove.
4. Use Playwright web-first assertions and fixtures. Control test data and await observable results. Do not use fixed sleeps, blanket retries, or global timeout increases to hide a race.
5. Add an axe-core WCAG 2.2 A/AA gate in representative rendered states, including revealed errors and overlays. Verify keyboard, focus, zoom, and actual assistive technology manually; an axe pass is not proof of conformance.
6. Use visual diffs for stable layout contracts, not for interactions that semantic assertions can prove. Pin browser, fonts, viewport, locale, color scheme, and fixtures. Disable nonessential motion and mask only genuinely variable content; review each changed baseline.

## Verification

- [ ] Cover a successful path, empty and error states, recovery, and keyboard use for each changed high-risk flow.
- [ ] Demonstrate that the checks fail when the target behavior is deliberately broken. Keep test accounts and fixtures independent across workers.
- [ ] Run the narrow suite and rerun a suspected flaky test in isolation and under normal concurrency. Inspect trace, screenshot, and requests before changing the wait strategy.

See [testing pyramid and selectors](references/testing-pyramid-and-selectors.md) for example assertions and accessibility gates.
