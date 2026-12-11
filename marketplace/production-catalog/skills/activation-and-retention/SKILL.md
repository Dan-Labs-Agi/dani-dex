---
name: "Activation and Retention"
description: "Diagnose product-led growth (PLG) by defining first value, comparing activation and retention cohorts, and designing an onboarding change tied to a meaningful product outcome."
---

# Activation and Retention

## Inputs

Use the primary user job, event definitions, recent cohort counts or an aggregate export, and onboarding or support notes. Identify whether first value is received by a person or a workspace. Without data, produce a candidate event and instrumentation plan.

## Workflow

1. Define a first-value event that means the job was completed, not that setup started. Write the event, entity, entry action, window and exclusions. Example: a workspace completes and shares its first report within seven days, not merely creates a workspace.
2. Compare candidate events by later repeat value for comparable and mature entry cohorts. Keep acquisition source and account size visible. Note that association does not show the event caused retention and avoid events that use future information.
3. Map time to value and eligible-to-completed counts for each prerequisite. Check event integrity and prerequisites before acting on a drop. Separate required setup from optional configuration.
4. Propose one intervention at the greatest evidenced obstacle: guided default, sample data, contextual help, or removing a nonessential step. State who should not see it and what failure should return the user to the old path.
5. Use comparable cohorts or a randomized holdout, where feasible. Measure activation and a later repeat-value outcome; check support burden, accessibility, completion quality and opt-out. If data is too small, observe people attempting the task and label findings qualitative.

## Output

- **Metric contract:** entity | entry | first value | time window | repeat value | exclusions.
- **Cohort view:** entry period | eligible | activated | repeat users | maturity | known confounders.
- **Intervention:** obstruction | evidence | experiment | guardrail | rollback.

Use Lifecycle Email to design messaging after the milestone and Landing Page Conversion for loss before signup. Do not alter product behavior without approval.
