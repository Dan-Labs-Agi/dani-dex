---
name: "Metric Definition and Driver Tree"
description: "Define a metric contract and separate exact mathematical drivers from hypotheses about what moves the outcome."
---

# Metric Definition and Driver Tree

## When to use

Use when a team disagrees on a KPI or needs a consistent map from outcome to inputs. Use KPI Dashboard after the contract is agreed.

## Inputs

- The decision, intended owner and existing definition variants.
- An approved metric registry or dataset with dated totals, or a pasted schema and edge-case records.

## Steps

1. Give the metric a plain-language purpose, formula, grain, entity key, event and time basis, numerator and denominator, exclusions, null rule, owner, source and freshness threshold.
2. Classify the metric as additive, additive over some dimensions only, or non-additive. For a rate, specify how to aggregate the underlying counts. For a balance, specify period-end or average, not sum of daily snapshots.
3. Map exact decompositions with units and check that children use the same cohort and window. Label a behavioral leading indicator as a hypothesis, not an algebraic branch.
4. Make worked examples for typical, borderline and excluded cases. For a definition change, run old and new on a common period when possible, quantify the difference and propose a dated cutover.
5. Give each branch an owner, controllable lever, direction of success and a counter-metric that guards against gaming.

## Checks

Revenue = orders × revenue per order only when refunds, inclusion rules, and the zero-order case are handled consistently. Weekly distinct users are not the sum of daily distinct users.

## Output

Return a proposed metric card, driver tree with edge types, test cases, and unresolved choices with a decision owner.

## Approvals and stop conditions

Do not change a published measure or replace historical results until the metric owner approves the contract and cutover.
