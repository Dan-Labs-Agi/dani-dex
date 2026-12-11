# Chart selection and accessibility

| User question | Default | Avoid |
| --- | --- | --- |
| How did this change? | Line with ordered time and labeled gaps | Joining missing samples without disclosure |
| Which category is larger? | Sorted horizontal bars with zero base | 3D bars or changing the axis for each group |
| Are two variables related? | Scatter with units and visible encoding | Inferring causation or hiding overplotting |
| What is the exact figure? | Data table, with filters that match the chart | Hover-only readings |
| Where is the change from baseline? | Diverging bars with a shared midpoint | Diverging color without a meaningful center |

Use an HTML description and equivalent table for a non-interactive SVG chart. This schematic assumes `series` contains normalized records and `formatValue` distinguishes missing from zero.

```tsx
<figure aria-labelledby="trend-title">
  <figcaption id="trend-title">Weekly order volume</figcaption>
  <p>Orders rose in four of the last six reported weeks.</p>
  <TrendSvg series={series} aria-hidden="true" />
  <details>
    <summary>View weekly orders as a table</summary>
    <table>
      <caption>Reported order totals by week</caption>
      <thead><tr><th scope="col">Week</th><th scope="col">Orders</th></tr></thead>
      <tbody>
        {series.map((sample) => (
          <tr key={sample.week}>
            <th scope="row">{sample.week}</th>
            <td>{sample.total == null ? "Not reported" : formatValue(sample.total)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </details>
</figure>
```

If the chart has an interaction that is not available elsewhere, do not hide it from assistive technology. Give it an equivalent control and expose the selected result in a status or detail region. For large Canvas plots keep brush, zoom, legend and range controls as HTML; use a bounded device pixel ratio and visible-range aggregation.

- [ ] Check a grayscale rendering and at least two color-vision simulations. Pale yellow should not carry a required distinction on white.
- [ ] Verify axis domains, date zone, rounding, unit, aggregation and sample count. Use the same display precision in accessible alternatives.
- [ ] Test no results and missing points; only numeric zero may appear as zero.

Sources: [W3C complex images](https://www.w3.org/WAI/tutorials/images/complex/), [D3 scales](https://d3js.org/d3-scale), [ECharts ARIA guidance](https://echarts.apache.org/handbook/en/best-practices/aria/).
