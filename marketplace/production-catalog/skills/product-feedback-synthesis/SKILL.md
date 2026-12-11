---
name: "Product Feedback Synthesis"
description: "Turn interview notes, tickets and feedback into traceable customer problems, with deduplicated counts, segment limits, and research questions."
---

# Product Feedback Synthesis

## When to use

Use when product feedback is spread across tools and the team needs to decide what to investigate. Do not use as a support reply or as a vote on the roadmap.

## Inputs

Read supplied tickets, notes, surveys and usage data, or query the named authorized tools. Agree on dates, segments and what counts as a distinct event, customer, or account. Note channels not included and the exposure each channel gives.

## Steps

1. Log the source and unit for each record. Redact personal identifiers in the shared output. Merge duplicate references to the same incident but keep all source links.
2. Code each relevant episode for job, context, problem, consequence and workaround. Keep requested features in a separate field. Split multi-topic records but do not count a customer twice within one theme.
3. Group cases by shared mechanism, not just shared keywords. Recheck borderline cases, and keep contrary examples or complaints that only occur in a specific role, plan or workflow.
4. Count distinct affected units by theme and channel. State the denominator only if known and relevant; otherwise say, for example, “12 unique accounts among 60 reviewed tickets,” not “20% of customers.” Keep severity separate from frequency.
5. Triangulate high-impact themes with discovery or usage where available. Propose follow-up for weak signals, including whom to ask or what event to measure. Escalate a single serious issue even if it has few mentions.

## Output

```
Corpus / period / inclusion / counting unit:
| Theme | Context and observed cost | Distinct count | Sources | Counterexample |
| Uncertainty | Next check | Decision it informs | Owner |
```

## Checks

Do not equate loud channels or repeated tickets with prevalence. Do not group conflicting needs into one generalized demand. Quote only what the record supports, and keep raw customer notes private.

## Source and adaptation

Original workflow informed by Product Talk's interview synthesis guide and an archived r/ProductManagement discussion on connecting customer discovery to the roadmap.
