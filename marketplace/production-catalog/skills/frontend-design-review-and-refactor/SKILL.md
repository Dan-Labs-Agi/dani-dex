---
name: frontend-design-review-and-refactor
description: Review frontend code or migrate legacy UI when component coupling, CSS conflicts, bundle growth, or accessibility risk require a safe, measurable plan.
---

# Frontend design review and refactor

1. Establish scope, behavior to preserve, target users, performance limits and browser support. Record the before state in the production build: representative screenshots, keyboard sequence, network and bundle evidence, and loading, empty, partial, error, and offline states where relevant.
2. Trace one user action end to end before proposing a solution. Find the owner of data, transitions and rendering. Prop drilling is evidence only if it causes unnecessary dependencies or invalidation. Prefer moving state to its owner and passing explicit slots or callbacks before adding context, global state, or abstractions.
3. Identify CSS conflicts by computed style, cascade layer, specificity and source order. Quantify duplicate rules and arbitrate ownership. Diagnose bundle cost by route and import chain; do not flag dependency size or code length without showing reachable cost.
4. Rank findings by effect, reach and evidence. For each, give a path or reproduction, the expected result, the actual result and the smallest fix. Distinguish verified defects from unconfirmed risks and discretionary design changes. Reproduce regressions with keyboard and assistive technology where relevant.
5. Use a strangler-fig migration: freeze the public behavior, add a narrow seam, and swap one complete surface at a time. Keep old and new variants behind a reversible boundary only during migration. Do not put a visual redesign and a structural rewrite in the same slice unless the request requires it.
6. Close the migration: verify equivalent visuals and behavior, measure the target improvement, remove superseded paths and flag, update call sites, and document rollback. Do not keep two stores or stylesheets as permanent sources of truth.

## Verify

- [ ] Compare representative baseline and candidate states in the same browser, viewport, fonts, locale and fixtures. Inspect expected and unexpected differences.
- [ ] Test keyboard, focus restoration, screen reader naming, themes, error and empty cases. Verify real routes, not just isolated examples.
- [ ] Compare route bytes, render traces or specificity before and after. Record each actual finding with evidence, severity, and a safe cutover plan.

See [refactor and audit rubric](references/refactor-and-audit-rubric.md).
