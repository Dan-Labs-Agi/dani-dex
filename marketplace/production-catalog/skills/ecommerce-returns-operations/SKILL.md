---
name: "Ecommerce Returns Operations"
description: "Set up a Shopify or DTC return disposition workflow and diagnose costly SKU-level return reasons with mature order cohorts."
---

# Ecommerce Returns Operations

## Inputs
Use the policy in effect at purchase, delivery and return windows, regional requirements, de-identified order-line returns, refund events, warehouse inspections and cost data. Separate cancellations and chargebacks from physical returns.

## Procedure
1. Map request → eligibility review → authorization → transit → inspection → refund/exchange → disposition. Define owner, due date and exception for each state. Map condition and evidence to restock, refurbish, quarantine or dispose. Do not auto-deny an eligible return or restock an uninspected item.
2. Report returned units / delivered units by delivery cohort after the return window matures. Separate requested, received and refunded units and use deduplicated order-line keys. Split variant, lot, reason and disposition. Define cost per returned unit: reverse freight, handling, nonrecoverable product and re-shipping, less recoveries; keep refunded revenue separate.
3. Rank issues by excess rate vs comparable variants, volume, cost and severity. Verify sample inspection records before attributing fit or damage to a product. Test a targeted fix such as measured size guidance or packing changes; check matured rate and conversion, not only fewer requests.
4. Test late delivery, gift, damaged item, partial refund, swap and failed inspection. Route legal/window exceptions to the owner and store only minimum necessary customer data.

## Deliverable
Return the RMA workflow, reason taxonomy, cost and cohort table, change proposal and approval checklist. Do not issue refunds, deny requests or change policy without authorization.

References: Shopify return rules and self-serve returns.
