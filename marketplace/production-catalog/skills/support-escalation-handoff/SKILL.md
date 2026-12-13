---
name: "Support Escalation Handoff"
description: "Prepare a support escalation that names the decision, evidence, owner, urgency and next customer checkpoint."
---

# Support Escalation Handoff

## When to use

Use when frontline support cannot resolve a case or a policy requires specialist review. Use Support Incident Intake to link multiple reports to a possible incident.

## Inputs

Read the case history and escalation policy in open helpdesk or issue tracker tabs, or ask for pasted case notes, approved diagnostic evidence and the owner directory. Get the next customer update and any previous handoff.

## Steps

1. Choose the escalation type: technical diagnosis, policy exception, incident, or restricted security, privacy or legal review. Use the authorized path for restricted cases.
2. Lead with one action the receiver can take: reproduce a failure, decide an exception or confirm an owner. Give the verified impact, workaround and deadline with each source.
3. Include only needed evidence: timestamps with zone, affected versions, expected vs actual behavior, steps already tried, sanitized error text and access-controlled links. Mark reproduction as confirmed, reported or not attempted.
4. Name the current owner, proposed owner, acknowledgment checkpoint and customer update owner. If there is no acknowledgment by the policy checkpoint, use its fallback.
5. Draft the customer holding note separately. Say what is being checked without leaking internal discussion or promising a fix.

## Output

`Escalation type | Ask | Impact | Evidence and gaps | Current / proposed owner | Acknowledgment deadline | Customer update owner and checkpoint`

Example ask: “Confirm whether invoice export fails for build 61 when the date filter is empty. Support verified steps 1–3 on a test account; two customer reports are linked.”

## Approvals and stop conditions

Do not send, page, transfer or attach restricted evidence without approval. Do not ask the customer for secrets or repeat unsupported diagnostic steps. Do not mark the case handed off until accepted or policy confirms transfer.

## Common failures

A forwarded thread with no ask; an unverified root cause in the subject line; no named owner for the customer.

## Source and adaptation

The customer-support-ops skill on GitHub informed the evidence checklist; public support-to-engineering practice informed the explicit decision and acknowledgment fields.
