---
name: "SKU Demand Forecast"
description: "Build a weekly ecommerce SKU and location forecast from in-stock sell-through, known events, and baseline error, with low and high demand cases."
---

# SKU Demand Forecast

## Inputs
Use dated units ordered by SKU, channel and location; cancellations; daily availability; stock transfers; promotions; launch dates; and variant or bundle mappings. Choose one calendar and keep returns separate from demand.

## Procedure
1. Build a complete weekly grid. Separate missing data, true zero sales and zero during unavailability. Split bundle demand into components only for the purchasing view, and avoid counting the bundle a second time.
2. Estimate baseline using comparable in-stock weeks. A recent weighted average is a candidate, not a default winner; compare it to a simple trailing average or same-season baseline on prior windows. For partially out-of-stock weeks, state the imputation and range. Do not divide by in-stock days unless demand exposure was comparable.
3. Backtest over the same horizon the buyer uses. Report WAPE as sum absolute error / sum actual units and signed bias as sum forecast minus actual / sum actual. If actual units sum to zero, report absolute unit error. Group sparse variants at family level and allocate by a documented mix; mark new products as analog-based.
4. Add promotions, launch, seasonality and ramp as dated adjustments with owners. Produce low/base/high cases using relevant historical errors or explicit assumptions. Rank exceptions by margin at risk and replenishment horizon rather than unit demand alone.

## Deliverable
Return weekly units by SKU and node, demand cases, assumptions, error and override log. Hand purchase decisions to Inventory Reorder Plan.

Reference: Shopify inventory reports.
