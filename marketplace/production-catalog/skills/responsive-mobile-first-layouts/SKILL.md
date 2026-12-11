---
name: responsive-mobile-first-layouts
description: Build or audit mobile-first web layouts when navigation, embedded panels, safe areas, touch targets, or images must adapt across devices and container widths.
---

# Responsive mobile-first layouts

1. Start with the main task at the narrowest supported layout. Set content order before breakpoints. Derive breakpoints from real content collisions, not device model names. Keep focus order aligned with reading order; CSS visual reordering does not move keyboard focus.
2. Use intrinsically responsive flex or grid, wrapping and `minmax(0, 1fr)` before adding queries. Use viewport media queries for app navigation and named container queries for reusable cards or panels. Do not infer touch from width; use input media features only for enhancements.
3. Choose `svh` for a stable minimum when browser chrome expands, `dvh` when the panel should resize as chrome changes, and natural flow for long content. Use safe-area insets with `viewport-fit=cover` only when drawing edge to edge; include `env(safe-area-inset-*)` in padding for affected edges. Test virtual keyboard behavior on real devices instead of assuming dynamic viewport units track it.
4. Adapt a persistent sidebar into a named modal drawer for secondary navigation or a bottom bar for a few primary destinations. Preserve active state, routes and keyboard order. If the layout changes while the drawer is open, close it, release scroll lock, and move focus to a meaningful surviving element.
5. Set a 44 by 44 CSS pixel target for ordinary touch controls. Provide space between actions, visible labels and alternative gestures. Do not require hover, drag, or swipe to complete a critical flow.
6. Set image candidates with `srcset` and a truthful `sizes`; use `picture` for different crops or formats. Supply intrinsic dimensions or an aspect ratio per crop, and lazy-load only noncritical images. Never ship a desktop image to a narrow slot just because CSS shrinks it.

## Verify

- [ ] Check portrait and landscape, zoom, long translations, touch and keyboard. Test just below and above each breakpoint and in two slot widths at one viewport.
- [ ] Open the virtual keyboard, expand and collapse browser UI, and check safe areas and sticky navigation. Verify focus and scroll are not trapped.
- [ ] Inspect the selected image candidate at multiple widths and DPRs. Check missing images and slow image loading for layout shifts.

See [responsive layout patterns](references/responsive-layout-patterns.md).
