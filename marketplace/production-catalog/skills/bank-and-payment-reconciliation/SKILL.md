---
name: "Bank and Payment Reconciliation"
description: "Reconcile bank, card, and payment processor balances to the general ledger; explain timing differences, show payout components, and document unmatched items."
---

# Bank and Payment Reconciliation

## When to use

Use to prove an account balance for a specific statement period. Use transaction coding first if the ledger does not yet include the transactions.

## Inputs

Read the authorized statement, general-ledger movements and previous signed reconciliation, or use uploaded copies. For a processor, also get settlement detail with payout IDs, fees, refunds, disputes, reserves and currency.

## Steps

1. Check account, entity, currency, statement dates and the prior ending balance. Freeze an as-of export. Flag missing opening balances or statement pages before giving a conclusion.
2. Match by transaction ID first, then by amount, date and reference. Group a payout by batch ID: sum signed charges, refunds, fees, disputes and reserve movements. Tie the batch to the clearing ledger and its net settlement to the bank. Never count the bank payout as new revenue.
3. Split remaining items into timing, missing book entry, duplicate, or unresolved. Trace prior timing items to later clearance; escalate stale items by the owner's policy. Keep posted and proposed adjustments separate.
4. Bridge statement ending to adjusted bank balance (add deposits in transit, deduct outstanding payments, show bank errors separately). Bridge ledger ending to adjusted book balance with proposed book entries. Report the difference without a balancing plug.

## Checks

- Each matched amount is used once; compare in the same currency or show the rate and separate FX difference.
- A proposed entry is not a posted entry. A nonzero unexplained difference or missing evidence keeps the status open. No ledger changes or transaction actions.

## Output

`Account | Statement end | Adjusted bank | Adjusted books | Difference | Status | Reviewer`

Attach an exceptions table: `Item | Date | Amount | Timing or error | Evidence | Proposed action | Owner | Due`.
