---
name: "Growth Experiment Review"
description: "Review a completed growth experiment or A/B test. Verify assignment, exposure and event collection before interpreting lift, then recommend rollout, rollback, a rerun or further learning."
---

# Growth Experiment Review

## Inputs

Use the pre-run decision rule, group allocation, eligible and exposed counts, outcome counts, observation dates, unit of assignment, guardrails and known deviations. Read authorized aggregate data or pasted exports. If the experiment has not run, use GTM Test Plan instead.

## Workflow

1. Recover the intended hypothesis, primary outcome and smallest worthwhile effect. Mark any threshold chosen after seeing data as exploratory. Confirm every arm had time to reach the planned observation window.
2. Check randomization unit and group leakage, data loss, event definitions and duplicate outcomes. Compare observed counts with planned allocation using an appropriate sample-ratio check; investigate unexpected imbalance before trusting lift. Do not remove a group after seeing results to rescue the test.
3. Compare groups using the original assigned eligible unit when possible. Give numerator, denominator, rate, absolute percentage-point difference and relative difference when the control rate is positive. Use uncertainty estimates suitable for assignment and analysis; if these cannot be calculated, give descriptive differences only.
4. Read adverse outcomes and economic value alongside the primary metric. Do not interpret an unplanned subgroup or early peek as conclusive evidence. For uncontrolled before/after results, describe concurrent changes and limit causal claims.
5. Classify the test as supports rollout, does not meet the target, inconclusive, or invalid. Explain why, who decides, and how to monitor or reverse a rollout.

## Output

- **Integrity checks:** check | evidence | pass/fail/unknown | effect on interpretation.
- **Results:** group | eligible | outcomes | rate | differences | guardrails.
- **Decision:** recommendation | grounds | uncertainty | owner | next review date.

Do not report non-significance as equivalence or change live experiment allocation or rollout without approval.
