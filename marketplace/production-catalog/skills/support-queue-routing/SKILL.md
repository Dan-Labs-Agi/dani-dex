---
name: "Support Queue Routing"
description: "Map support tickets to the right queue and owner with ordered routing rules, a safe fallback and a dry run for ambiguous cases."
---

# Support Queue Routing

## When to use

Use to assign a triaged batch or review queue rules. Use Support Ticket Triage when severity or urgency has not been classified.

## Inputs

Read a signed-in helpdesk view and the routing directory, or ask for sample tickets, queues, skills, on-call coverage and exceptions in pasted or uploaded form. Get misroute examples and current queue owners when reviewing existing rules.

## Steps

1. Extract issue type, affected product, language, required permissions and current ownership. Separate confirmed fields from inferred tags.
2. Keep restricted issues in their authorized queue. Next check incident linkage or an existing accepted owner. Then match product, language and coverage. Prefer written precedence if the team has one.
3. Pick one accountable queue. Use the intake fallback when confidence is low, a required field is absent or no eligible queue is staffed. Name the review owner and the time to review from policy.
4. When changing rules, replay past examples without writing to the helpdesk. Include two rules matching one ticket, no rule matching, an unavailable owner, a reply reopening a ticket and a sensitive case.
5. Keep the first matching rule and its reason for audit. Reassign only when the receiving owner accepts or the documented transfer rule takes effect.

## Output

`Ticket | Rule matched | Target queue and owner | Fallback | Confidence and evidence | Review trigger`

For a rule review include current vs proposed destinations, correct routes out of reviewed tickets, fallback count, sensitive misroutes and the rollback owner. Example: `T-17 | restricted billing evidence | payments review | restricted intake after hours | verified dispute ID | check coverage at shift change`.

## Approvals and stop conditions

Keep this a dry run until approved. Do not transfer restricted attachments to a general queue or invent a team, shift or service promise.

## Common failures

Last matching rule wins by accident; assignment loops between teams; the fallback queue has no owner.

## Source and adaptation

Zendesk omnichannel routing guidance and the customer-support-ops skill on GitHub informed the queue ownership and fallback checks.
