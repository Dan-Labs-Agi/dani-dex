---
name: "Vendor Renewal Review"
description: "Build a renewal register from contract notice dates, actual utilization, and switching costs. Prepare renew, reduce, replace, or cancel recommendations."
---

# Vendor Renewal Review

## Inputs

Read the signed contracts and amendments, vendor owner list, recent invoices, usage reports and security or support issues, or ask for permitted extracts. Confirm notice calendar, decision authority and permitted communication channel.

## Steps

1. For each agreement, record term, renewal mechanism, notice method, recipient, time zone, and any business-day convention. Calculate the latest notice date from the signed terms and verify which amendment applies. Unsupported dates are urgent verification items.
2. Work backwards from notice: negotiation, security/privacy review, switching lead time and internal approval. Add an owner and an earlier internal decision date. Flag any date inside the lead-time buffer.
3. Compare current tier, utilization and service performance with projected need. Estimate the cost of renew-as-is, rightsizing and replacement over the same term, including migration, overlap, data export and exit fees.
4. Propose an action, dependencies and contingency. For exit, plan for data export, access removal, retention or deletion obligations, successor and service continuity. Draft but do not send any notice.
5. After an owner provides approval or delivery evidence, record the decision and proof separately. A draft notice is not proof of cancellation.

## Checks

- Urgency uses notice date, not renewal date. Flag missing contract or unclear receipt requirements before recommending non-renewal.
- Do not accept a quote, cancel service, renew a contract or remove access.

## Output

`Vendor | Renewal | Verified notice deadline | Decision by | Owner | Utilization | Options/cost | Evidence/status`

Return the next decisions in due-date order and any draft notices for review.
