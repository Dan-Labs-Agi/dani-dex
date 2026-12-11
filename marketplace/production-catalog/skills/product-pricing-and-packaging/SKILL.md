---
name: "Product Pricing and Packaging"
description: "Compare plans, entitlements, prices and billing units against customer value, affordability, cost to serve, and the risks of moving existing customers."
---

# Product Pricing and Packaging

## When to use

Use when changing a tier, charge, limit, or billing unit. The output is a recommendation and validation plan, not a billing or contract change.

## Inputs

Use supplied plan terms, usage distributions, costs, contract constraints and customer interviews, or read the named billing and product reports. Redact account details. Ask for the objective, segments and current entitlements if missing.

## Steps

1. Define the target: conversion, expansion, unit economics or simpler buying. Record the baseline and constraints, such as a minimum margin or a limit on bill shock.
2. Compare candidate value metrics against how customers get value, predict spend and expand. Check metering reliability, auditability and incentives. A bill for every click may punish adoption when clicks do not track value.
3. Make a tier matrix: buyer and job, included outcomes, gates, starting price, included units, overage and upgrade trigger. Check permissions, billing period, currency, and contractual exceptions. Keep feature packaging separate from the numerical price.
4. Model the current and proposed bill for low, typical and heavy usage from observed distributions; label fabricated scenarios as illustrative. Compare revenue and cost to serve under explicit assumptions. Mark where a plausible change in conversion or churn reverses the recommendation.
5. Look for evidence of actual trade-offs: recent purchases, lost deals, downgrade behavior and buyer interviews. Date public competitor prices and include their billing terms. Treat stated willingness to pay as a signal, not as measured demand.
6. Plan validation, then compare keeping existing terms, timed migration and opt-in. List notice requirements, billing edge cases, approvals, measures, and stop conditions. Obtain user approval before any paid test, notice or billing change.

## Output

```
Objective / segment / constraints:
| Plan | Customer job | Entitlements and limits | Billing unit and price | Upgrade trigger |
| Usage case | Current bill | Proposed bill | Cost assumption | Effect |
Evidence / modeled scenarios / unresolved questions:
Recommended test with success and stop thresholds:
Existing customer treatment / approvals / rollout gate:
```

## Checks

Match monthly and annual units before comparison. Flag missing usage or cost data. Do not imply that a competitor's listed price is its contract price or that a simulated bill is forecast revenue.

## Source and adaptation

Original workflow informed by OpenView's value metric guide, Lenny's interview with Rahul Vohra, and phuryn/pm-skills.
