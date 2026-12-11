---
name: "Support Payment Dispute File"
description: "Prepare a response file for a formal payment dispute with the verified deadline, reason-specific evidence and approval owner."
---

# Support Payment Dispute File

## When to use

Use after the payment processor lists a dispute or chargeback. Use Support Refund Review for a refund request with no formal dispute.

## Inputs

Read the dispute record, order and payment history in tabs the user opened, or use a sanitized processor export and pasted records. Get the processor's reason code, response deadline and timezone, amount, transaction ID, prior refunds and relevant policy.

## Steps

1. Record the current state and exact processor deadline. If unclear or passed, flag it immediately to Payments. Do not infer dates from the customer's message.
2. Match the transaction. Build a sourced timeline: payment, fulfillment or access, cancellation or refund, customer contact and dispute opened.
3. Match proof to the reason. For not received, use dated delivery or access evidence; for canceled recurring charges, use the terms disclosed and the cancellation timing; for duplicate charges, compare distinct transactions and order records.
4. Mark material gaps and contradictory evidence. Use redacted, legible records and follow the processor's evidence limits. Distinguish observed facts from a suggested defense.
5. Recommend “review to accept,” “review to challenge,” or “needs evidence,” with rationale and owner. Treat the processor's rules and the user's authority as controlling.

## Output

`Dispute / deadline | Reason and amount | Timeline | Evidence by claim | Missing or contradictory evidence | Recommendation / approval owner`

Example: `Canceled subscription | Plan terms shown at checkout; cancellation requested before disputed renewal; verify processor timestamps before recommending a response.`

## Approvals and stop conditions

Do not accept, challenge, submit evidence, issue a refund or contact the cardholder without explicit approval and the processor's permitted path. Do not invent proof or include payment credentials.

## Common failures

Uploading broad unfiltered chat logs, submitting terms with no record of disclosure, or treating a chargeback as a routine refund.

## Source and adaptation

Stripe's Respond to Disputes and Dispute Evidence Best Practices informed the deadline and reason-specific evidence checks.
