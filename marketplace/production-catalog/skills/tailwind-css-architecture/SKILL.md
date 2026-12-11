---
name: tailwind-css-architecture
description: Build or refactor Tailwind CSS v4 layouts and component styles when utilities repeat, embedded panels must adapt to their container, or RTL and responsive behavior need correction.
---

# Tailwind CSS architecture

## Workflow

1. Confirm Tailwind v4 and inspect the CSS entry, directives, cascade layers, and source scan paths. Record public tokens and component APIs before the refactor. Do not introduce a v3 configuration path into a CSS-first project.
2. Put invariant utility tokens in top-level `@theme`. Use `@theme inline` to expose scoped semantic variables. Put browser defaults in `@layer base`, component defaults in `@layer components`, and custom utility rules in `@utility`. Keep ordinary utilities at the layout call site when they express local intent.
3. Use flexbox for one axis and Grid for tracks. Choose Subgrid only when nested items must share parent tracks. Put a named `@container` on the owning wrapper and query it from descendants; use viewport breakpoints for page-wide layout. Make the base usable without Subgrid or wide inputs.
4. Use logical properties and utilities for padding, margin, inset, and text alignment. Mirror directional icons when the action uses reading direction, but keep media controls and numerals in their expected order.
5. Consolidate repeated semantic variants with the existing recipe system or CVA. Enumerate full utility names in source. Do not build strings such as `bg-${tone}-500`. Do not rely on concatenation order to resolve conflicts; omit competing classes or use a merge helper that supports the project's Tailwind version.
6. Prefer bounded `clamp()` with rem limits and a fluid middle term for headings. Check what happens at text zoom before adopting a new fluid role.

## Rules

- Extract a component for shared behavior or a stable design contract, not just to make a class list shorter. Extract a utility when the same CSS behavior belongs at multiple call sites.
- Do not introduce global `!important`, deep selector overrides, arbitrary-value repeats, or a component variant for every layout exception. Do not use container queries to infer touch input.

## Verification

- [ ] Compare the production CSS size and confirm every variant appears in it. Check packages outside automatic scan paths.
- [ ] Render the same item in a narrow sidebar and a wide main region at the same viewport width. Test just below and above the container threshold.
- [ ] Check RTL, long translations, zoom, an empty grid, and visible keyboard focus. Verify the flat-grid fallback as well as Subgrid.

See [CSS v4 patterns](references/css-v4-patterns.md) for layout, tokens, and variants.
