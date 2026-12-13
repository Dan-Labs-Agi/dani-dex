---
name: "Metric Anomaly Investigation"
description: "Triage an unexpected KPI move, test for data defects, and quantify the segments that contributed to it."
---

# Metric Anomaly Investigation

## When to use

Use on a new spike, drop, or alert. Use Weekly Business Review after the anomaly is understood or explicitly marked unresolved.

## Inputs

- Metric definition, alert window and baseline, materiality rule and data freshness.
- Approved data or export with independent control totals, pipeline status, and relevant release or business dates.

## Steps

1. Reproduce the alert with its exact filters and as-of time. Use a comparable baseline by weekday or business calendar. Check if the observation is outside expected variation and material enough to act on.
2. Rule out partial periods, delayed data, broken joins, duplicate events, definition changes, and denominator shifts. Compare an independent system if available. Record what evidence would refute a suspected data defect.
3. Break the movement into disjoint segments and rank contribution in original units, not percent alone. For a rate, compare within-segment rates and changes in weights. Use an explicit exact decomposition or show the interaction residual.
4. For the leading candidate, check timing, exposure and a control slice not expected to move. Look for a conflicting observation rather than relying on a coincident launch.
5. Decide whether the signal is a confirmed measurement issue, a verified observed move with unknown cause, expected variation, or unresolved. Assign owner and next discriminating check.

## Checks

A rate can fall while every segment rate rises if volume shifts to a lower-rate group. Do not confirm causality if any link in the evidence chain is untested.

## Output

Return the alert reproduction, total delta, driver bridge, evidence for and against candidates, verdict, and next check with owner.

## Approvals and stop conditions

Do not change alert thresholds, backfill production data or send an incident notice without approval. If the source is stale, mark the KPI unverified.
