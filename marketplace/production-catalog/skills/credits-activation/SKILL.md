---
name: "Credits Activation"
description: "Confirm that a credit really posted, then test it with real workloads. Only a visible balance, a working API call, or written confirmation counts. Covers receipts, card and fee policy, auto-renewal and expiry reminders. It never enters a card or pays."
---

# Credits Activation

## When to use

- A program says "approved" and the user needs to know whether the credit is usable.
- A credit has activated and the team wants to know if the provider works for their product.
- Not for chasing the vendor. Use Credits Follow-up.

## Inputs

1. **The program and the approval message.**
2. **Access.** A dashboard in a signed-in tab, or a screenshot or balance the user pastes.
3. **The team's money policy.** Which card may be used, for what, and the largest charge that needs approval. If
   unset, ask the founder once and remember the answer.
4. **The production workload.** What the product really does.

## Steps

1. Do not call it activated on an "approved" email. Look for the balance on the dashboard, a real API call that
   returns success, or written confirmation.
2. Capture a receipt the same day: a screenshot of the balance page or the call result.
3. Confirm in writing which resources the credit covers, for example which GPU types. Some compute credits exclude GPUs.
4. Record the expiry and any monthly cap. Plan to use short-expiry credits fast.
5. Run two or three workloads that match production, not "hello world". For an agent product: a structured-output
   planning call, a long reasoning or debugging call, and a multi-tool routing call.
6. Measure latency, token throughput and output validity. Note retired models and endpoints that only reason.
7. Report to the founder in one page. Say whether the provider is usable.

## Money hygiene

- A small activation fee is common for a first cloud project. Follow the team's policy. Without one, ask first.
- Separate a verification hold from a real charge, and name which one the step needs.
- Never remove a card from an account. It can void the credit.
- Set a cancellation reminder the day a free plan activates, not the month it renews.

## Checks

- Each receipt names the program, the date and what it shows.
- "Activated" appears only with a receipt.
- Workload results show real numbers from real calls, never estimates.

## Output

Per program: status (approved only, activated, broken), receipt, covered resources, expiry, workload results,
open risks, next step.

## Approvals and stop conditions

- Never enter a card, pay a fee, accept terms, or change a plan.
- Stop and ask when a step needs money.
- If a call fails, report the failure as it is. Do not retry with other credentials.

## Common failures

- Celebrating "approved" before the balance is visible.
- Credits that expire unused.
- Terms nobody read: publicity, auto-renewal, training restrictions.
