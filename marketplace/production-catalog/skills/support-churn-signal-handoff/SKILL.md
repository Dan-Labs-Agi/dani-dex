---
name: "Support Churn Signal Handoff"
description: "Identify explicit cancellation intent and unresolved support friction in tickets, then draft a factual handoff to the accountable owner."
---

# Support Churn Signal Handoff

## When to use

Use when a ticket suggests the customer may leave because of an unresolved support issue. This is not account health scoring, renewal forecasting, sales outreach or a retention offer.

## Inputs

Read the ticket history and escalation rules from tabs the user opened, or ask for sanitized threads, relevant events and the owner directory. Get outstanding actions, prior checkpoints, and any explicit customer request.

## Steps

1. Extract the customer's stated intent and the underlying issue. Preserve a short redacted quote and source date. Distinguish an explicit request to cancel from a threat to switch, from a complaint without intent.
2. Identify verified supporting friction: unresolved repeated contacts, broken work, failed workaround or missed promise. Deduplicate related tickets. Flag conflicting or missing evidence instead of assuming it.
3. Classify as explicit intent, needs owner review, or insufficient signal. A single low rating, high ticket volume, or an angry tone is not proof of churn.
4. For actual cancellation requests, follow the normal cancellation path promptly. Do not add a retention gate. For other cases, transfer the evidence and next support step to the accountable owner.
5. Keep the customer action and next checkpoint with frontline support until a handoff is accepted. Reassess from new evidence, not a fixed churn score.

## Output

`Ticket | Signal class | Customer words and date | Verified open issue | Current / receiving owner | Next step and checkpoint`

Example: “Customer said ‘we may switch if export still fails tomorrow’; export failed twice, alternative not verified. Handoff: support lead checks alternate path; no cancellation requested.”

## Approvals and stop conditions

Do not contact the customer, offer discounts, change a subscription or label the account as lost. Do not delay or conceal cancellation.

## Common failures

Inferring churn from tone, copying a whole thread into a broader channel, and transferring account risk without a named support action.

## Source and adaptation

Intercom customer feedback measurement and support-led escalation practices informed the evidence-first handoff. Commercial account planning stays out of scope.
