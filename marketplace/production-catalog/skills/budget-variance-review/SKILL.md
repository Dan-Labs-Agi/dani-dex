---
name: "Budget Variance Review"
description: "Explain actuals against budget and the last forecast, quantify operating drivers, and turn material variances into a reforecast decision list."
---

# Budget Variance Review

## Inputs

Get closed actuals, the approved budget, prior forecast and driver data from authorized files or exports. Confirm reporting period, currency, account mapping and materiality rules. If none exist, rank deltas without marking them immaterial.

## Steps

1. Match scope, period, FX basis and account mapping. Keep a frozen budget column. Show month and year-to-date separately and compare with the prior forecast in its own column.
2. Calculate `actual - plan` and mark favorable/unfavorable by line type: higher revenue is generally favorable, higher cost unfavorable. Use `delta / abs(plan)` if plan is nonzero; otherwise mark percent not applicable.
3. Investigate material movements with source detail and owner validation. Where revenue is quantity times price, bridge volume at plan rate and price at actual volume; isolate mix or FX with a stated method if needed. Tie explained drivers plus residual to the total change.
4. Classify causes as timing, recurring run-rate, one-off, or unresolved. For timing, state the expected catch-up month. For recurring changes, quantify future months and full-year effect in a proposed reforecast. Distinguish actual evidence from owner explanations.

## Checks

- No offsetting favorable line hides a material adverse driver. Unexplained residuals stay visible.
- One-time and timing differences do not automatically change future run rate. Do not overwrite the budget or approved forecast.

## Output

| Line | Actual | Budget | Delta | F/U | Driver and evidence | Full-year effect | Owner / action |
| --- | ---: | ---: | ---: | --- | --- | ---: | --- |

Return three decisions or fewer, plus an appendix for unresolved drivers.
