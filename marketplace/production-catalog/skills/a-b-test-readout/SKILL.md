---
name: "A/B Test Readout"
description: "Check experiment integrity before interpreting effect estimates, guardrails, and a ship, hold, or investigate recommendation."
---

# A/B Test Readout

## When to use

Use after randomized exposure begins. For a test that has not run, write a test plan instead.

## Inputs

- The registered hypothesis, assignment unit and allocation, eligibility and exclusions, primary and guardrail metrics, worthwhile effect, stopping rule, and observation windows.
- Authorized assignment, exposure, and outcome data or an export at the assignment unit. Aggregate counts may support simple binary outcomes, but may not support clustered or ratio inference.

## Steps

1. Reconstruct planned and actual dates, ramp phases, and unit counts by arm. Test sample ratio mismatch against the expected allocation for the eligible randomized population; account for known ramp or strata. Investigate unexplained mismatch, contamination, change in logging, unequal follow-up, and missing joins before reading lift.
2. Use the assigned population for the primary intention-to-treat comparison. Do not condition on treatment-affected exposure or activity. Match uncertainty to the randomization unit and metric; use cluster-aware inference for account assignment.
3. Show control and treatment counts and rates, absolute difference, relative lift when the control supports it, and the interval at the plan's confidence level. Report guardrails and the registered rule for multiple outcomes or looks.
4. Compare the effect interval to the worthwhile change and guardrail limits. Mark unplanned slices exploratory. If someone stopped after checking a fixed-horizon test early, label nominal inference unreliable unless the chosen stopping method covers it.
5. Recommend ship, hold, or investigate with a reason. Distinguish insufficient precision from evidence that meaningful effects are unlikely.

## Checks

A change from 10% to 11% is +1 percentage point and +10% relative lift. A small p-value cannot repair an assignment problem. A large p-value does not prove equivalence.

## Output

Return validity verdict, arm table, effect and guardrail intervals, deviations from plan, a decision with owner, and the next observation needed.

## Approvals and stop conditions

Do not change rollout or allocations. With unresolved assignment bias or missing primary outcome logs, hold the decision and return a diagnosis, not a winner.

## Research

Microsoft Research, Diagnosing Sample Ratio Mismatch in A/B Testing, for the validity gate.
