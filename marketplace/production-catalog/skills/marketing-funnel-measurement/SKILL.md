---
name: "Marketing Funnel Measurement"
description: "Create a marketing analytics tracking plan or audit funnel metrics from acquisition to revenue. Define event contracts, attribution windows, consent, identity and data quality checks."
---

# Marketing Funnel Measurement

## Inputs

Use the decision to be made, funnel stages, event or report schema, campaign naming and a sample export. Read only authorized data. If tracking is not live, return an instrumentation plan and verification checklist rather than fabricated totals.

## Workflow

1. Draw the path from entry to qualified outcome. For each stage define name, owner, trigger, entity, timestamp, denominator, counting window and exclusions. Prefer one canonical conversion from the system that owns it (for example, completed order from billing).
2. Map anonymous-to-known joins only where authorized and necessary. Keep free-text fields and direct identifiers out of campaign URLs and events. For each event state whether and when consent allows collection, and what happens when it is declined.
3. Standardize source, medium and campaign values, with an example and a controlled vocabulary. Define first-touch or last eligible touch, lookback, direct traffic and unknown source. Do not label attributed revenue incremental.
4. Reconcile by event count, number of unique entities and sum of value at the same timezone, window and currency. Check duplicates, retries, test traffic, missing properties, late events and refunds. Never add two reporting systems' conversions without reconciliation.
5. Write an end-to-end verification fixture: expected event order, allowed properties, behavior when consent is declined and who checks the resulting report. Prioritize broken measurement before optimization.

## Output

- **Tracking specification:** stage | trigger | entity | properties | source | counting rule | consent.
- **Reconciliation:** measure | first-party count | comparison | discrepancy | suspected cause and check.
- **QA:** test path | expected events | report | owner.

Use Campaign Analysis to interpret campaign performance after data is trusted. Do not install tags or send identifiers to new destinations without approval.
