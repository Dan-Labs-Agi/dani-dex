---
name: "Support Incident Ticket Recovery"
description: "Reconcile linked support tickets after service recovery and draft closeout or follow-up for customers with residual impact."
---

# Support Incident Ticket Recovery

## When to use

Use once the incident owner confirms restoration and support must handle affected tickets. Do not use it to declare the incident resolved.

## Inputs

Read the incident closeout and linked helpdesk cases in tabs already open, or ask for a case export, the affected cohort, recovery evidence and the closure policy. Get known residual problems and previously promised follow-ups.

## Steps

1. Record the restoration evidence and its limits. Distinguish restored service, backlogged jobs, repairs that require customer action and unknown case outcomes.
2. Map each linked case to one state: recovered and verified; recovery pending or unverified; unrelated or unclear. Keep unlinked reports with matching symptoms in a review list.
3. Prioritize customers with ongoing impact or a promised checkpoint. Keep each case owner and retain its closure and communication rules.
4. Draft the case-specific closeout with what returned, what the customer must do if anything, and how to get help if the symptom persists. For still-affected cases, state the next check instead.
5. Reconcile counts against the source set before requesting approval. Give the incident owner a list of residual issues that need follow-up.

## Output

`Ticket | Incident match | Recovery evidence | Customer action | Draft status | Owner and next check`

Example: `T-96 | confirmed | service restored; queued export still pending | none yet | hold open | Billing Support checks job state at next verified checkpoint`.

## Approvals and stop conditions

Do not mass close, send compensation offers or resend jobs without approval. Do not say data is restored until evidence shows it for that customer's case or cohort.

## Common failures

Assuming green monitors resolve missing data; losing promises made before the outage ended; sending the same closeout to customers who need different steps.

## Source and adaptation

Atlassian's incident communication and postmortem guidance informed the distinction between service restoration and ticket-level recovery.
