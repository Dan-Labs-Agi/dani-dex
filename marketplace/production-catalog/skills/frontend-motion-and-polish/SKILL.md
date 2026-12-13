---
name: frontend-motion-and-polish
description: Design or audit micro-interactions and UI finish when transitions need clear intent, input feedback feels slow, or animation causes jank, visual shifts, or motion discomfort.
---

# Frontend motion and polish

## Workflow

1. Audit the static interface first: spacing rhythm, grid alignment, text hierarchy, contrast, touch targets, focus rings, and hover, pressed, disabled, pending, error, and success states. Do not use movement to hide layout or hierarchy errors.
2. Name what each transition explains: press, entry, exit, position, or status. Give input immediate feedback. Choose a small set of durations and curves by role. Use ease-out on entry, a shorter ease-in on exit, and an interruptible, well-damped spring only where tracking or continuity benefits from it.
3. Prefer animations of `transform` and `opacity`; confirm whether the browser composites them. Do not animate width, height, top, or box shadows on every frame of a frequent interaction. Use FLIP for reorder or layout continuity: measure before and after the layout change, invert the difference with a transform, then animate to the final position.
4. Handle rapid toggles and gesture cancellation. Preserve the underlying semantic action and keyboard path. Apply hover flourishes only when the input supports hover and do not hide essential controls from touch. Do not block scrolling for an ornamental gesture.
5. Implement a strict `prefers-reduced-motion` mode for CSS and scripted motion. Remove non-essential translation, scaling, springs, parallax, looping effects, and smooth scrolling on affected surfaces. Preserve immediate status, focus, and final state. Do not wait for a transition-end event to finish a functional action.

## Verification

- [ ] Test rapid open/close, interrupted reorder, keyboard use, pointer cancel, touch, and runtime changes to reduced-motion preference.
- [ ] Record on a representative device. At 60 Hz the full frame budget is about 16.7 ms; leave headroom and investigate dropped frames, paint, layout, and long tasks. Do not promise 60 fps from property choice alone.
- [ ] Compare static before/after states and inspect clip edges, icon alignment, motion while scrolling, and focus after an exit.

See [motion budgets and craft](references/motion-budgets-and-craft.md) for starting values and a FLIP pattern.
