---
name: "Product Launch Plan"
description: "Plan a product rollout with cohort gates, readiness evidence, accountable owners, rollback triggers, and a review of adoption and customer impact."
---

# Product Launch Plan


## When to use

Use for the product side of a feature launch, migration, or general availability decision. Use Launch Notes for a simple summary and checklist from merged changes. Do not use this skill to run a marketing campaign.

## Inputs

Use the supplied release scope, eligibility, dependencies, telemetry, and operational limits, or read the named release tracker and dashboards. Confirm the launch owner and who can pause or reverse a rollout.

## Steps

1. Define the outcome and the group that can use the change. List excluded accounts, plans, platforms, regions, and versions. Set the rollout level based on blast radius, migration risk and reversibility.
2. Work back from the next go/no-go. Give each readiness check an owner, due date, evidence and blocking status: instrumentation, data migration or compatibility, permissions, accessibility, help docs and support handoff.
3. Plan stages such as internal, pilot and wider availability. For each stage specify cohort, telemetry window, healthy signal, stop threshold, and decision owner. Check adoption and a harm signal such as errors, timeouts or support contacts.
4. Write the pause and rollback plan with triggers, permissions, and a way to verify recovery. State whether disabling the feature reverses data changes. If it does not, require an approved recovery or forward-fix plan before exposure.
5. Prepare a go/no-go record. Treat missing evidence for a mandatory check as not ready. Schedule an early health review and a later outcomes review with baselines, owners and follow-up decisions.

## Output

```
Launch objective / scope / eligible and excluded users:
| Readiness check | Owner | Evidence | Due | Blocking status |
| Stage | Cohort | Minimum observation | Advance and stop rules | Approver |
Rollback or recovery / verification / owner:
Go/no-go decision and unresolved risks:
Post-launch review dates and measures:
```

## Checks

Separate deployment from customer exposure. A date does not override a failed gate. Do not widen access, send announcements or change flags without explicit instruction.

## Source and adaptation

Original workflow informed by Safe Velocity: A Practical Guide to Software and the delivery workflows in phuryn/pm-skills.
