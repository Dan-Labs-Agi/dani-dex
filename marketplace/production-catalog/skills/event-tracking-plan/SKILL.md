---
name: "Event Tracking Plan"
description: "Specify product events and properties needed for analytics, with duplicate, identity, and privacy checks."
---

# Event Tracking Plan

## When to use

Use before instrumenting a new measurement or repairing an event gap. Use Funnel Analysis or Cohort Retention Analysis after trusted events exist.

## Inputs

- Business question, required measures, product flows and platform boundaries.
- Approved event catalog, sample payloads and consent rules, or pasted schemas and acceptance cases.

## Steps

1. Map each measure to an event and population. Prefer a durable business event at its authoritative source, for example order confirmed rather than button clicked when counting orders.
2. Define each event's name, owner, trigger, version, actor and object grain, event time versus ingestion time, deduplication key, and required and optional properties with valid types and values.
3. Specify retries, anonymous-to-known identity policy, client and server precedence, and behavior for offline or delayed delivery. Include exclusions for test traffic, cancellation, and consent where required.
4. Draft synthetic acceptance cases for success, failure, retry, out-of-order delivery, and absent consent. Each case states expected event count, required fields, and downstream metric effect.
5. Compare old and proposed events, plan parallel validation during cutover, and define a coverage, freshness and duplicate threshold with a monitoring owner.

## Checks

Refreshing a confirmation page must not create another order event. Do not send emails, free-form text or secrets as event properties. Test both invalid payloads and missing events.

## Output

Return a tracking matrix, representative safe payloads, test cases, migration and monitoring plan, and decisions that need owner approval.

## Approvals and stop conditions

Do not add production tracking or expand collection without approval. If consent, retention, or identity rules are unknown, keep the plan as a draft.
