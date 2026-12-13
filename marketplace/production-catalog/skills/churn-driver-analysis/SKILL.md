---
name: "Churn Driver Analysis"
description: "Separate churn measurement from diagnosis, then rank candidate drivers with exposure, timing, and evidence limits."
---

# Churn Driver Analysis

## When to use

Use for subscription cancellation, failed renewal, or a stated inactivity definition. Use Cohort Retention Analysis for general return behavior.

## Inputs

- Churn definition, effective date, at-risk unit, baseline and observation cutoff.
- Approved subscription, activity and reason data, or exported dated snapshots. Keep revenue and customer counts separate.

## Steps

1. Define the population at risk and when churn is counted. Distinguish requested cancellation, effective termination, payment failure, and reactivation. For an inactivity rule, wait until the full inactivity window has elapsed.
2. Build a starting-base rollforward. For each segment, report starting at risk, events and rate. Analyze revenue churn on starting recurring value using the agreed treatment of contractions and expansions.
3. Compare cohorts at similar tenure, plan, and calendar timing. Compare candidate signals measured strictly before churn using equivalent observation windows for non-churners. Separate voluntary and involuntary events.
4. Rank segments by excess lost accounts against an explicit reference rate and show the exposed population. For reason codes, show coverage and missing responses; treat self-report as one evidence source.
5. Propose follow-up checks that could disprove each candidate, such as matching by tenure or checking a product telemetry change. Do not claim a retention lever without stronger causal evidence.

## Checks

A 40% churn rate on five accounts is not automatically a larger business problem than 8% on a thousand. A post-cancellation field is not an early churn signal.

## Output

Return population contract, reconciliation, rates and counts, ranked candidate drivers, limits, and a named next check.

## Approvals and stop conditions

Do not contact customers or change billing. If at-risk status or follow-up is not reliable, withhold driver rankings and explain what data would resolve it.
