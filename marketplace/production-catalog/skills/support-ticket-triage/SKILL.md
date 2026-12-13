---
name: "Support Ticket Triage"
description: "Triage new support tickets by customer impact, urgency and the next SLA deadline. Return a priority, a rationale and the next action for each ticket."
---

# Support Ticket Triage

## When to use

Use at intake or when new evidence changes a ticket's priority. Use Support Queue Routing to decide which team takes it.

## Inputs

Read the helpdesk and SLA rules in tabs the user already opened, or use pasted tickets or an export and the team's written priority matrix. Get the timestamp, affected workflow and accounts, workaround, urgency, and any incident link. Ask for the smallest missing fact that would change the action.

## Steps

1. Record the reported symptom and verified impact separately. Link a matching active incident; retain each ticket's customer and SLA context rather than assuming all reports have the same cause.
2. Apply the team's matrix first. If none is supplied, use the provisional matrix below for ordering only, not for response commitments.
3. Compute the next due time using the applicable policy, start event, business hours, timezone and pause rules. Keep first response and resolution targets separate. Mark the deadline unknown if an input is missing.
4. Sort by priority, then earliest known next deadline, then oldest intake. Flag any clock already breached and any high-impact ticket with an unknown clock for manual review.
5. Specify what to do now, who should act and which new evidence changes the priority.

## Rubric

| Priority | Provisional evidence | Next action |
| --- | --- | --- |
| P1 | Credible data loss, account compromise, or widespread outage | Flag immediately for the designated urgent path |
| P2 | Core workflow blocked with no viable workaround, or a verified time-sensitive impact | Prioritize for prompt owner review |
| P3 | Limited degradation with a usable workaround | Route normally and share the verified workaround |
| P4 | How-to request, cosmetic issue or feature suggestion | Route to the normal queue |

## Output

`Ticket | Priority (provisional if needed) | Impact and evidence | Next SLA and source | Action and owner | Recheck trigger`

Example: `T-41 | P2 provisional | Invoice export blocked for one team, no workaround confirmed | unknown: no SLA policy | Billing Support checks export scope | raise if same symptom confirmed across accounts`.

## Approvals and stop conditions

Do not change ticket priority or page anyone without approval. For possible security or data-loss reports, flag the authorized urgent route without waiting for full confirmation. Do not investigate beyond the approved support evidence.

## Common failures

Ranking by angry wording, treating missing scope as zero impact, or assuming an automatic acknowledgment stopped the SLA clock.

## Source and adaptation

Zendesk's SLA and priority guidance and the customer-support-ops skill on GitHub informed the split between observed impact and response clocks.
