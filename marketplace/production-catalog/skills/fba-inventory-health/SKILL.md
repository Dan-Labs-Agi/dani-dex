---
name: "FBA Inventory Health"
description: "Triage stranded Amazon stock, delayed receipts, aging units and capacity limits, and decide what should be transferred, recovered or removed."
---

# FBA Inventory Health

## Inputs
Use FBA inventory, shipment status, age buckets, capacity, stranded reason codes, sell-through, removal quotes and warehouse stock. Join seller SKU, ASIN and FNSKU in the same marketplace and at a common cutoff.

## Procedure
1. Reconcile available, inbound, reserved, unfulfillable and stranded inventory separately. A shipment checked in is not stock available to buy. Match shipment IDs and receiving dates; do not create a duplicate inbound shipment because one is slow.
2. Calculate available cover as sellable units / expected daily FBA demand, with zero-demand cases flagged instead of divided. Compute projected sellable stock by week and compare against receiving lead time and dates when aged fees change.
3. Put a row in the exception queue for each shortage risk, listing/offer block, receipt mismatch or aged lot. Give evidence, units affected, last action date and owner. For aging items, compare expected contribution from sale less incremental fees to net proceeds from removal, liquidation or disposal using current quotes.
4. For capacity constraints, rank inbound candidates by shortage timing, contribution at risk and cubic volume. Distinguish listing remediation from a physical inventory move. Verify recovery in available status or an official case before closing the issue.

## Deliverable
Return the SKU exception queue with order of actions, fee assumptions, supporting evidence and approval needs. Do not submit removals, new shipments, liquidations or disputes without approval.

Reference: eComEngine FBA Inventory guide.
