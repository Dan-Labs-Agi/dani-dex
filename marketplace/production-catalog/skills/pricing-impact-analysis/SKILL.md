---
name: "Pricing Impact Analysis"
description: "Separate realized price, volume and mix effects, then bound what the evidence says about pricing response."
---

# Pricing Impact Analysis

## When to use

Use after a price change or to evaluate a pricing hypothesis with observed transactions. Use A/B Test Readout for a randomized pricing test.

## Inputs

- Price policy, dates, currency, unit, discount/refund rules and decision.
- Authorized line-level transaction data or exported price and quantity by stable product or plan and period.

## Steps

1. Compare like products, billing terms, regions and currencies. Calculate realized net price as net receipts divided by quantity. Treat new or discontinued products separately rather than inventing their previous or current prices.
2. For matched products, choose a decomposition order and state it. For example, at baseline volume, price contribution is the sum of baseline units times price change; the rest is quantity change valued at current price. If splitting quantity into overall volume and mix, reconcile the resulting bridge to total net revenue.
3. Compare volume, conversion, renewal and contribution margin where available. Align maturity windows; distinguish sales lag from demand change.
4. Check discounts, competitor or assortment changes, seasonality, and eligibility selection before interpreting demand. For a credible comparison group, inspect pre-period trends and exposure; state its limitations if it was not randomized.
5. Bound the business decision with price/volume scenarios. Report elasticity only if the design supports that interpretation; an observed before/after ratio is not causal elasticity.

## Checks

An increase in average price with no SKU price changes can be pure mix. Reconcile the bridge including entry, exit, adjustments and any residual.

## Output

Return the net revenue bridge, comparable slices, response evidence and limitations, and a decision or proposed test with a margin guardrail.

## Approvals and stop conditions

Do not publish or change prices. If net price or unit definitions differ across periods, report comparability gaps before interpreting the movement.
