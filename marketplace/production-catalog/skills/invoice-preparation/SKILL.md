---
name: "Invoice Preparation"
description: "Prepare a B2B invoice from signed terms and delivery evidence. Check billing entity, PO, quantities, tax, due date, and duplicate or credit risk before release."
---

# Invoice Preparation

## Inputs

Get the signed order or statement of work, accepted milestone or usage records, customer billing profile, tax instructions, and existing invoice/credit history. Use authorized workspace records or ask for redacted exports. Confirm which legal entity bills and which entity pays.

## Steps

1. Match the contract, PO and delivery records. Verify milestone acceptance or billable usage through the cutoff. Put scope changes without written approval in an exception list instead of billing them.
2. Use the customer billing contact and submission channel on file. Verify legal name, billing address, currency, PO and invoice numbering. Flag new payment instructions for independent confirmation via an established channel; do not copy them from an email.
3. Build dated lines with quantity, rate, discount and subtotal. Apply tax only from the approved tax treatment. Account for previously billed amounts and credits without duplicating either. Calculate the due date from the contractual trigger and terms; do not assume it starts at issue date.
4. Search existing records using customer, contract, service period, PO and milestone. If a finalized invoice is wrong, prepare the correction route for review; do not silently change a finalized document or reissue its number.
5. Prepare the invoice and a delivery checklist with required attachments and portal receipt field. Mark the batch draft until an authorized reviewer approves issue and delivery.

## Checks

- Lines, credits, approved tax and total reconcile in one currency.
- Missing acceptance, tax treatment, bill-to information or a required PO blocks release. Do not send or finalize the invoice.

## Output

`Customer | Contract/PO | Billable period or milestone | Qty × rate | Credit/tax | Total | Due date | Evidence | Release status`

Add a draft cover note with invoice ID, contractual reference, due date and approved submission path.
