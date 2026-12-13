---
name: "Purchase Approval and Matching"
description: "Route purchase requests for approval and check invoices against approved purchase orders and receipt evidence before payment review."
---

# Purchase Approval and Matching

## Inputs

Use authorized requests, budget policy, vendor records, POs, receipt or service-acceptance evidence and invoices; otherwise request redacted copies. Confirm spend authority, tolerance policy, entity and currency.

## Steps

1. For a new request, capture purpose, cost center, budget remaining, full commitment including renewals, required date and vendor alternatives. Route at the full commitment value; check linked purchases for threshold splitting.
2. Confirm vendor identity and whether due diligence and contract review are complete. Independently verify any payment-detail changes using the established vendor contact and finance controls. Do not copy or expose full bank details.
3. For an invoice, compare PO, goods receipt or service acceptance, and line-level invoice: item, quantity, unit price, currency, tax, shipping and cumulative billed amount. Check vendor/invoice ID and prior payments for duplicates. Do not compare each partial invoice against the full PO in isolation.
4. Route mismatches by cause: quantity to receiving, rate or scope to procurement, coding/tax to finance. If a non-PO exception is allowed, document the policy and obtain the required approval; never invent a receipt.
5. Separate requester, approver and payment role per policy. Prepare a release recommendation, not an actual order, ledger entry or payment.

## Checks

- A tolerance applies only when the written policy gives the amount and scope. Hold if identity, receipt, authorization or duplicate concern remains unresolved.
- Log who reviewed what evidence and when. Label `ready for payment review` separately from `paid`.

## Output

`Request/PO/invoice | Vendor | Amount | Budget owner | Match status | Exception and evidence | Reviewer/date`
