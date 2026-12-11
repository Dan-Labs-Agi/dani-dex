---
name: "Support Voice of Customer Report"
description: "Turn support evidence into a decision-ready voice-of-customer report with theme counts, impact, redacted examples and accountable next steps."
---

# Support Voice of Customer Report

## When to use

Use for a weekly or monthly support-to-product report. Use Support CSAT Review for survey metrics and Support Ticket Taxonomy for tagging rules.

## Inputs

Read helpdesk and survey feedback already open to the user, or use date-bounded redacted exports or pasted notes. Get the audience, prior report, unit of analysis, covered channels and reporting period.

## Steps

1. State window, channels, source population and usable record counts. Deduplicate forwarded and merged tickets. Keep counts by source when identities cannot be joined reliably.
2. Code by the customer's task and friction. Count distinct tickets and distinct affected accounts when possible. If one ticket can have multiple themes, say that row totals can exceed the population.
3. Rank by reach and consequence: blocked, degraded, or preference. Call out severe low-volume issues separately. Separate factual impact from a suspected cause and proposed solution.
4. Compare only equivalent windows and coverage. Highlight taxonomy or source changes. Use short redacted examples from different cases and flag selection bias.
5. Write a request for each top theme: a decision or investigation, an owner, a checkpoint and a measurable sign of improvement. Include the status of previously accepted actions.

## Output

`Theme | Tickets / eligible tickets | Distinct known accounts | Customer impact | Redacted evidence | Change vs prior | Requested decision / owner / checkpoint`

Example: “Export unavailable: 22 of 480 eligible tickets across 15 known accounts; 8 core reporting tasks blocked; Product to check the date-range limit before the next report.”

## Approvals and stop conditions

Do not send the report or file product commitments without approval. Omit identifying details and explain when missing coverage prevents comparing periods or estimating prevalence.

## Common failures

Ranking only by the loudest customer, adding overlapping slices, or turning an anecdote into a revenue estimate.

## Source and adaptation

Intercom's customer service metrics guide, KCS content-health practices and public Reddit helpdesk discussion about auditing repetitive tickets informed the reporting and prioritization checks.
