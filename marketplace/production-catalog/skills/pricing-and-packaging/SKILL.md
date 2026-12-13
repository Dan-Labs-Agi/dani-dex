---
name: "Pricing and Packaging"
description: "Design or review subscription tiers, pricing metrics and product packages. Model customer bills, gross margin and migration impact before proposing a price or packaging test."
---

# Pricing and Packaging

## Inputs

Use authorized tiers and entitlements, aggregate usage and billing data, discounts, costs to serve, historical conversion and churn, and notes about price objections. Confirm the segment, buying motion, and pricing objective. If numbers are missing, return formulas and identify the required inputs; do not guess willingness to pay.

## Workflow

1. Map customers by job and growth pattern. Separate a price problem from a packaging, expectation or cost-to-serve problem. Note whether the decision concerns new accounts, renewals or both.
2. Compare candidate billing units by how well they track value, whether a buyer can forecast the bill, whether the product can measure the unit, and how easily incentives can be distorted. For each, state failure modes such as bill shock, seat sharing or idle usage.
3. Draft packages around jobs and service levels rather than a pile of feature gates. For each tier list target job, value included, entitlement, limit, overage and upgrade trigger. Explain how the buyer would know which tier fits.
4. Simulate representative low, typical and high usage for each tier. Use the same billing period and currency; distinguish base charge, included units and overage. Estimate gross margin as (revenue minus direct cost) divided by revenue when revenue is positive. Stress test discounts and heavy usage.
5. Propose a comparison or limited quote test. Set a cohort, baseline, decision date and stop conditions. Track conversion, realized revenue and retention at consistent windows; add support burden, refunds and bill shock as guardrails. Label findings from a small sample as directional. Plan notice, renewals, grandfathering, rollback and customer support for existing accounts.

## Output

- **Tier table:** segment | included value | limits | base price | overage | upgrade trigger.
- **Scenario table:** usage | current bill | proposed bill | cost | margin | impact.
- **Decision:** why this metric, top risk, smallest validation step and migration gate.

Separate competitor benchmarks and interview price guesses from observed purchase behavior. Do not change entitlements, prices or invoices, or publish price pages without approval.
