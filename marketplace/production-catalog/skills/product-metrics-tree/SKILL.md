---
name: "Product Metrics Tree"
description: "Define a North Star measure of customer value, connect it to measurable inputs and guardrails, and specify the events and denominators needed to trust the tree."
---

# Product Metrics Tree

## When to use

Use when teams cannot explain how their work moves a product outcome, or when several dashboards count the same behavior differently.

## Inputs

Read supplied strategy, candidate events and dashboard definitions, or use the named analytics catalog. Ask about the population, intended customer value, reporting period, and available data. Do not assume analytics access.

## Steps

1. Propose a repeated behavior that reflects value received. Compare it with an easy but weak proxy, such as logins, and state what evidence links the proposed measure to durable customer or business outcomes.
2. Break the metric into inputs. Label mathematical identities separately from hypothesized drivers. For example, weekly successful exports equals weekly users who completed an export multiplied by mean successful exports per such user. Better onboarding may improve the first input, but that is a hypothesis, not an identity.
3. For each node define entity, eligible population, event or source, numerator, denominator if applicable, deduplication, window and timezone, owner, and lag. Check joins, segment overlaps and period boundaries.
4. Add guardrails for failure, harm or cost. Pick inputs a team can influence. Check the trend against at least one segment breakdown and a historical value or retention measure when data is available.
5. Reconcile a closed period against the source. If events are missing, make an instrumentation and validation plan. Return definitions with unverified values blank rather than inventing a baseline.

## Output

```
North Star / intended customer value / evidence:
  Input → relationship (identity or hypothesis) → owner
  Guardrail → threshold or baseline → owner
| Metric | Population and grain | Formula and time window | Source | Quality check |
Instrumentation gaps / decision this metric supports:
```

## Checks

Do not add rates or count overlapping segments twice. An identity must reconcile within expected rounding, not just look correlated. Make denominators visible and handle a zero denominator as undefined unless a documented contract says otherwise.

## Source and adaptation

Original workflow informed by Amplitude's North Star Playbook.
