---
name: "Price Change Rollout"
description: "Prepare a price-change rollout by customer cohort with contract and notice checks, billing test cases, migration controls, and rollback criteria."
---

# Price Change Rollout

## Inputs

Read approved pricing terms, customer contracts, billing exports and notice policies, or ask for redacted copies. Confirm approver, proposed effective date, billing cadence, currencies, discounts, legacy exceptions and the support owner.

## Steps

1. Group by product, current terms, renewal date, and eligibility: new customers, eligible renewals, fixed-term/grandfathered, and unknown. Keep customers with no verified contract or notice rule out of the migration list.
2. Calculate old and new effective invoices, including discounts, proration, tax treatment and rounding. Estimate revenue and margin impact with churn/downgrade scenarios; separate gross uplift from net effect.
3. Create a rollout timeline from notice and effective dates. Draft notices with old/new rate, effective date, billing period and help path. Route ambiguous terms and any jurisdiction-specific obligations to the responsible reviewer.
4. Require preview test cases for mid-cycle changes, annual renewals, discounts, credits, usage and unchanged accounts. Compare previews to approved amounts in a non-production environment if available.
5. Propose a pilot with a hold point; find errors before additional cohorts move. Define rollback owners, triggers, and how wrongly issued invoices would be reviewed and corrected. Do not assume a rollback cancels sent notices or finalized charges.

## Checks

- No moved customer violates a confirmed contract or notice deadline. Preview and approve communications and billing as separate actions.
- Do not update subscriptions, send notices, or charge anyone.

## Output

`Cohort | Count | Old/new bill | Contract evidence | Notice by | First affected invoice | Status | Owner`

Add the draft notice and a go/hold/rollback checklist.
