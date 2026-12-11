---
name: design-system-tokens
description: Design or audit semantic tokens when a UI needs consistent colors, spacing, typography, or light, dark, and high-contrast themes. Use for token migrations and Tailwind CSS v4 theme APIs.
---

# Design system tokens

## Workflow

1. Inspect the active theme selectors, CSS layer order, component library, token generator, and supported browsers. List raw colors, spacing, type sizes, and their most common call sites. Keep existing public token names if they already express intent.
2. Model primitives as scales, then map roles such as surface, text, border, focus, and action/on-action to primitives per theme. Add local component aliases only for a contract that a component must expose. A theme changes role values, not markup.
3. Make an sRGB baseline before adding OKLCH colors that use the Display P3 gamut. For each hue, grade lightness in one direction and adjust chroma by stop; the same chroma does not fit each hue and lightness. Inspect gamut and contrast from rendered pairs, not from OKLCH lightness differences.
4. Use a 4 px spacing unit at the default root size. Give controls, groups, and sections repeatable tiers. Permit 1 px borders and optical corrections as documented exceptions. Use bounded rem-based type with a viewport term for fluid roles; verify text zoom and long labels.
5. Expose semantic aliases as top-level Tailwind v4 `@theme inline` variables so theme scopes can override the resolved values. Keep component defaults in the component layer so utilities can override them. Migrate one complete surface before removing old aliases.

## Rules

- Pair foreground roles with their intended backgrounds. Audit normal text at 4.5:1, large text at 3:1, and required control boundaries and state indicators at 3:1 against adjacent colors. Include opacity, overlay composition, hover, selected, and focus states.
- Set `color-scheme` for native controls. Test a system-dark preference and an explicit light override. Product high contrast and OS forced colors are separate: preserve system colors and add shape or outline, not just hue.
- Do not put raw palette steps in component states, add one-off tokens for every value, or let a generator and hand-edited CSS both own the same token.

## Verification

- [ ] Record raw-value counts and exceptions before and after. List new roles, owners, affected pairs, and migration or removal dates.
- [ ] Inspect sRGB, P3, light, dark, high contrast, and forced colors. Verify scoped themes and first paint without a theme flash.
- [ ] Record failing pairs and locations, and test typography at 200% zoom and dense content at narrow widths.

See [OKLCH and theme tokens](references/oklch-and-theme-tokens.md) for the cascade and audit matrix.
