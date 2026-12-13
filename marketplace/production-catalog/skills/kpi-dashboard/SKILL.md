---
name: "KPI Dashboard"
description: "Build a decision-first KPI dashboard with metric definitions, targets, freshness checks, and drilldowns for exceptions."
---

# KPI Dashboard

## When to use

Use for repeated monitoring by a named audience. Use Weekly Business Review if the deliverable is a weekly decision memo rather than a standing view.

## Inputs

- Audience, decision cadence, target or action threshold, and the owner who acts.
- An approved BI tool or exported data and metric definitions. A table or workbook is enough for an offline draft.

## Steps

1. Ask what the audience does if a number is off target. Keep one headline outcome, its actionable drivers, and any guardrail. Drop measures with no decision or diagnostic use.
2. Give each measure a grain, formula, source, unit, exclusions, time basis, refresh expectation, and target owner. Align the comparison to the same elapsed days when showing a partial period.
3. Draw the overview as current value, trend, target gap, and last successful refresh. Use a line for time, bars for categories, and a table for exact values. Use direct labels and a text status as well as color.
4. Add only filters that change a decision. Use a drilldown to show which region, product, or cohort drove an exception. State whether the denominator or target changes with a filter.
5. Reconcile one complete period to the approved source. Try the default view, a filtered view, a low-count slice, no data, and a stale refresh. Check the overview totals against the drilldown where measures are additive.

## Checks

Do not render no data as zero. A filtered rate uses the filtered numerator and denominator, not the average of displayed rates. A stale view identifies the last complete period.

## Output

Return the view or an offline dashboard spec, the measure dictionary, tested filter cases, and an owner and action for each threshold. Mark a mockup or unverified refresh plainly.

## Approvals and stop conditions

Do not publish, change permissions, or schedule refreshes without approval. Suppress sensitive small groups according to the owner's rule.

## Research

Anthropic Knowledge Work Plugins, Data: Build Dashboard, and a Reddit supply-chain dashboard critique, for separating the executive view from diagnostic detail.
