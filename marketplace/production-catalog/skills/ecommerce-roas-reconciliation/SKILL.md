---
name: "Ecommerce ROAS Reconciliation"
description: "Reconcile reported ad ROAS with net store revenue and contribution, diagnose attribution gaps, and produce channel budget decisions."
---

# Ecommerce ROAS Reconciliation

## Inputs
Collect daily ad spend and attributed conversions by channel/window, order and refund data, first-order flags, currency rates, product and variable costs. Record extract cutoff, time zone and conversion lag. Leave costs blank if missing; do not imply profitability.

## Procedure
1. Align day boundaries, currency, tax/shipping treatment and refund rules. Show platform ROAS as attributed revenue / spend; never sum overlapping platform attributed revenues as store revenue. Compare mature windows and break out view-through vs click where available.
2. Report blended MER as net store revenue / total paid-media spend, and new-customer CAC as total defined acquisition spend / verified new customers. Define revenue and spend scope and keep both constant. For pre-media contribution rate c > 0, break-even ROAS is 1 / c only when the ROAS numerator uses the same net revenue basis. At 40%, break-even is 2.5×.
3. Build an explanation bridge for refunds, repeat customers, attribution windows, channel overlap and missing spend. Mark differences that cannot be reconciled at order level. Show contribution after ads in dollars, by product/cohort where costs and allocation are defensible.
4. Rank actions by expected profit and data confidence. If two windows differ because of promo, stock or seasonality, do not infer causation from the change. Define a contemporaneous control or geo holdout to estimate incremental revenue, incremental spend and uncertainty before a material shift.

## Deliverable
Return a KPI table, reconciliation exceptions, and budget recommendation with acceptance and rollback gates. Do not change live budgets without approval.

References: Common Thread contribution margin; a Shopify operator discussion on Reddit (archived discussion) illustrates attribution vs lift, not causal proof from a pause.
