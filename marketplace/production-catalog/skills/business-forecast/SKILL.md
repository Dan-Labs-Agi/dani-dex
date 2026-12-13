---
name: "Business Forecast"
description: "Forecast a business measure with rolling backtests, a simple baseline, and uncertainty that matches the planning horizon."
---

# Business Forecast

## When to use

Use for demand, volume, or workload when a time series is available. Use Spreadsheet Scenario Model to answer what happens if assumptions change.

## Inputs

- Target, cadence, decision horizon, reporting units, and a dated history from an approved source or file.
- Known future calendar events, historical revisions if available, and the relative cost of over- and under-forecasting.

## Steps

1. Build a regular period index. Distinguish missing periods, true zeroes, and incomplete periods. Document changes in definition or one-time shocks; preserve raw values.
2. Choose a naive or seasonal-naive baseline based on cadence. Add at most a few models that match available history and seasonality. Use future regressors only if known at the forecast origin; otherwise label them scenarios.
3. Backtest on rolling origins at the actual decision horizons. Recreate what was known at each origin when vintages exist. Fit imputations and models on training periods only.
4. Compare MAE, signed bias with its convention, and error by horizon. If using a percentage metric, handle its zero-denominator cases explicitly. Select a model for stability and decision cost, not in-sample fit.
5. Refit on the latest complete history and report prediction intervals if the method supports them. Check empirical coverage on the backtest. Keep a scenario range separate from a statistical interval.

## Checks

A forecast for four weeks ahead must be compared with four-week-ahead errors, not one-step errors. If the candidate does not improve the baseline enough to change a decision, keep the baseline.

## Output

Return dated forecasts, low and high values with their meaning, backtest folds and errors, assumptions, and a refresh trigger. State how little history limits long-horizon claims.

## Approvals and stop conditions

Do not update a planning system, place orders, or commit spend. When history is too short or not comparable, return a conditional scenario rather than an unsupported point estimate.

## Research

Forecasting: Principles and Practice, time series cross-validation.
