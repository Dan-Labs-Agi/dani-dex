---
name: "Support Refund Review"
description: "Evaluate a refund request against the policy in force, check payment state and duplicate risk, and draft a recommendation and reply."
---

# Support Refund Review

## When to use

Use for a customer's refund or credit request. Use Support Payment Dispute File when the processor already lists a formal dispute.

## Inputs

Read the verified order, payment and dated refund policy in signed-in tabs, or use redacted transaction details and pasted policy. Get channel, currency, captured amount, refund history, dates and reason. Request only the minimum verification allowed by policy.

## Steps

1. Match the requester and transaction. If unmatched, request approved verification. If a dispute is open, route to Payments before moving money. If not captured, route for payment-state review, not a refund promise.
2. Check already refunded or pending amounts and processor state. If records disagree, stop for Payments review. Never recommend above the verified refundable balance.
3. Apply the policy version in force for the transaction and request, including its window, product, channel and exceptions. Record the applicable clause and date arithmetic. If policy, facts or authority are missing, mark pending review.
4. Recommend full, partial, deny under policy, or refer for exception. State currency and arithmetic and distinguish a refund to the payment method from a credit.
5. Draft a customer reply with the confirmed decision or decision owner. Distinguish approved, initiated, pending, failed and completed; cite an approved arrival range only if applicable.

## Output

`Masked reference | Payment state | Policy clause and date | Refundable balance | Recommendation and amount | Approval owner | Customer draft`

Example: “Captured USD 80, refunded USD 20, no pending refund or dispute shown; at most USD 60 remains before the policy cap.”

## Approvals and stop conditions

Do not issue a refund, cancel a subscription or send a reply without approval. Do not request full payment details. Refer exceptions or local legal questions to the authorized owner.

## Common failures

Using today's policy on an earlier purchase without checking, issuing two refunds, or telling the customer a pending refund has settled.

## Source and adaptation

Stripe's refund and payment cancellation documentation informed the payment-state and refund checks. The user's actual policy controls eligibility.
