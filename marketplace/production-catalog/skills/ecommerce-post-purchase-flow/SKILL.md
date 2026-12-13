---
name: "Ecommerce Post-Purchase Flow"
description: "Design order education, replenishment and repeat-order email or SMS flows that respect fulfillment, refunds, consent and product cadence."
---

# Ecommerce Post-Purchase Flow

## Inputs
Use placed, shipped, delivered and refunded event samples, repeat orders by SKU, cancellation and return policy, customer consent, existing transactional and promotional automations, and care instructions.

## Procedure
1. Keep order receipts and delivery notices separate from marketing. Map each marketing step to an observable event and owner. Use delivery for usage guidance where available. If it is missing, label the fulfillment-based fallback and allow for transit delays.
2. Segment first and repeat orders and product family; suppress cancelled, returned and open replacement orders where relevant. For consumables, estimate time to second order with a mature cohort and observed reorder intervals, noting non-repeaters and incomplete windows. Offset the reminder by delivery time, not an arbitrary monthly cadence. Do not prompt replenishment when stock is unavailable or a subscription replaces it.
3. Write timing, content purpose, channel eligibility and exits per step. Re-evaluate opt-in at send, defer to active service cases as appropriate, and stop repeat prompts after repurchase. Make every suppression lead to an explicit skip or valid next step.
4. Test partial fulfillment, replacement order, late delivery, refund between steps, SKU aliases and duplicate events. Compare repeat-order rate and net contribution for enrolled cohorts at the same maturity, with a holdout if feasible.

## Deliverable
Return the event table, draft sequence, cadence evidence and QA matrix. Hand review solicitation to Ecommerce Review Operations. Get approval before activation.

Reference: Klaviyo replenishment flows.
