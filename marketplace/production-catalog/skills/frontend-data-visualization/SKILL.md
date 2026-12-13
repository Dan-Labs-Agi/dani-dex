---
name: frontend-data-visualization
description: Design or repair charts and dashboards when data comparisons, accessible alternatives, responsive rendering, color safety, or sparse and missing data affect interpretation.
---

# Frontend data visualization

1. Define the question, data grain, denominator, unit and uncertainty. Choose marks that answer it: lines for ordered trends, bars for category comparisons, points for relationships, and tables when exact lookup matters. Never make software capability decide the chart.
2. Normalize and verify the data first. Distinguish no data, missing observations, zero, invalid totals and suppressed results. Preserve gaps in time series unless an explicit interpolation is labeled. Use zero as the base for magnitude bars, and explain an intentionally truncated line scale.
3. Choose the rendering approach by visible marks and interaction. Use responsive SVG for modest mark counts with inspectable semantics; use Canvas or WebGL for dense views only with an accessible equivalent outside the canvas. Recharts and Visx help for React, ECharts includes dense chart options, and D3 supports custom data transforms and scales; measure the actual workload.
4. Use tested Okabe–Ito categorical colors or a tuned OKLCH palette. Encode series with redundant shapes, dashes, or direct labels. Use monotonic lightness for sequential scales; reserve diverging scales for a meaningful midpoint. Test contrast and color perception in each theme.
5. Give the figure a readable title, takeaway, time range and accessible data table or equivalent. Make important tooltip values reachable by keyboard or available in that alternative. Avoid thousands of tab stops. Do not use an ARIA label alone for charts where the exact values matter.
6. Control density with ticks, optional drill-down and disclosed aggregation. Preserve units and filters across the chart and table. Remove decoration that obscures data; do not remove necessary comparison guides or labels.

## Verify

- [ ] Compare known data to rendering, table and tooltip values. Test zero, gaps, empty, single-point, extreme and negative data.
- [ ] Check small and wide containers, color-vision simulation, keyboard, touch and screen reader use. Verify tooltip dismissal and focus after a filter change.
- [ ] Measure render and interaction on target devices. Check whether aggregation hides peaks or shifts the apparent trend.

See [chart selection and accessibility](references/chart-selection-and-a11y.md).
