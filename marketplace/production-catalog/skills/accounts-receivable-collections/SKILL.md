---
name: "Accounts Receivable Collections"
description: "Triage overdue B2B invoices, track promises to pay and disputes, and draft staged reminders based on verified balances and customer history."
---

# Accounts Receivable Collections

## Inputs

Use an authorized aging export, invoice and credit history, cash applications, payment promises, contact details and collections policy. If those systems are unavailable, ask for dated exports and prior correspondence. Confirm the as-of date and escalation owner.

## Steps

1. Recompute open balances from invoices minus applied cash and approved credits. Bucket invoice balances by days past contractual due date; keep currencies separate. Flag unapplied cash, disputed charges and failed delivery before drafting any reminder.
2. Prioritize missed promises, cash-critical amounts and older balances using the owner's rules. Separate routine reminders, invoice corrections, disputes and escalation review. For disputes record the undisputed balance, issue, evidence, owner and next date.
3. Draft a reminder for verified unpaid items only: identify invoice, remaining amount, due date and verified payment path. Ask for an expected payment date or the blocker. Check for a prior message or automatic reminder before proposing another.
4. Log a promise as amount, currency, expected payment date and who made it. Verify settlement when due; move missed promises back to the queue. Provide forecast dates to finance with confidence and evidence.
5. For service holds, late fees, write-offs or third-party referrals, assemble the contract, invoice, delivery proof, correspondence and approvals for the authorized owner. Do not threaten or execute an escalation.

## Checks

- Compare with fresh deposits and credits before release of a draft reminder. Stop automated follow-up on disputes until the authorized owner decides the route.
- Do not send messages, apply cash, issue credits, or alter terms without approval.

## Output

`Invoice | Currency and open amount | Days late | Queue reason | Last contact | Promise | Next owner/date`

Draft: “Could you confirm when invoice [ID] for [balance], due [date], is scheduled for payment? If anything prevents payment, please tell us what you need.”
