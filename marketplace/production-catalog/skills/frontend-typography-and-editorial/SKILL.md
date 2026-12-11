---
name: frontend-typography-and-editorial
description: Set or repair web typography when articles, dashboards, or design systems need clearer hierarchy, stable font loading, fluid type, or better dark-mode reading.
---

# Frontend typography and editorial

1. Inventory roles by use: prose, labels, headings, metadata, figures and code. Set base size and rhythm first, then define a modular scale with few stable roles. Use spacing to show grouping and avoid forced all caps or excessive weight changes.
2. Choose bounded rem-based `clamp()` sizes for headings and predictable rem sizes for body text. Use a unitless line height and aim for 45–75ch for Latin prose, adjusted for typeface, language and subject. Do not use fixed heights or line clamps for essential text.
3. Inspect supported scripts, weights, glyphs and variable axes before choosing a face. Use semantic emphasis, real weights and appropriate OpenType features. Use tabular numbers for aligned values, proportional ones for prose, and verify that the font actually supplies the requested features.
4. Load only needed subsets and axes. Prefer WOFF2 and preload only the face that is both early and important. Use `font-display: swap` where text must show quickly, and fit fallback metrics using measured `size-adjust`, ascent, descent and line-gap values. Do not copy percentages from a different font pair.
5. Establish typographic rhythm with line heights, block margins and clear heading hierarchy. Check wrap, widows, quotation marks and numeric alignment against real content. Keep the semantic heading order independent of typography size.
6. Tune text roles per theme; muted copy is still text. Use measured contrast rather than light colors or thin weights to simulate hierarchy, and check selection, links, emphasis, and CJK and RTL samples.

## Verify

- [ ] View the same page with cached, cold and blocked fonts. Measure font-induced layout changes, test allowed scripts and detect unexpected synthesized weights.
- [ ] Check normal and dark themes, wide and narrow measure, 200% text scaling and long strings. Inspect links, footnotes, and mixed numerals.
- [ ] Confirm roles, leading, and fallback metrics are documented, and each preloaded face contributes to the first view.

See [typography scale and font loading](references/typography-scale-and-font-loading.md).
