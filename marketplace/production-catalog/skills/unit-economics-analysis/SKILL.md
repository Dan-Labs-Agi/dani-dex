---
name: "Unit Economics Analysis"
description: "Measure contribution margin, acquisition cost, and payback using consistent cohorts, cost rules, and observation windows."
---

# Unit Economics Analysis

## When to use

Use to decide whether an acquired customer or order cohort recovers its cost. Do not use it for booking entries or preparing financial statements.

## Inputs

- The decision, reporting currency and period, and unit (account, customer, order).
- Approved revenue, variable costs, and acquisition spend or uploaded totals, with cohort keys and the agreed cost policy.

## Steps

1. Define net revenue after discounts, refunds and credits. List included variable costs and allocation rules; show which costs are excluded and why.
2. Define fully loaded or incremental acquisition cost. Match spend to the relevant new paying cohort using an explicit lag or allocation method. Do not compare current spend with old acquisitions unless that mapping is justified.
3. Calculate contribution per unit and cumulative realized contribution per acquired unit by age. Keep customers who churned in the original denominator. Find the first age at which cumulative contribution meets acquisition cost, or report not reached by the observation date.
4. Show observed contribution separately from projected lifetime contribution. If a model fills the tail, show its retention and margin assumptions with sensitivities. Avoid a steady-state shortcut when churn or margin changes materially with tenure.
5. Reconcile all included spend and margin to control totals. Show marginal and blended results separately where both are available.

## Checks

Dividing total margin by the number of surviving customers overstates realized value per acquired customer. A young cohort has not necessarily failed to pay back.

## Output

Return cohort sizes, acquisition spend and cost, margin waterfall, realized payback curves, and sensitivity to the two least certain inputs.

## Approvals and stop conditions

Do not move budgets or alter source cost allocations. Withhold channel-level claims if attribution cannot tie spend to customers.
