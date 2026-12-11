---
name: "Inventory Reorder Plan"
description: "Calculate reorder points and purchasing quantities for ecommerce SKUs against demand, end-to-end lead time, safety stock, MOQs and cash limits."
---

# Inventory Reorder Plan

## Inputs
Use dated demand by SKU and node, sellable on-hand, open PO units and arrival dates, backorders, end-to-end lead-time history, case packs, MOQs, cash and storage limits. Note whether on-hand is already net of reservations.

## Procedure
1. Measure lead time from PO release to sellable receipt, including production, transport, customs and receiving. Build a dated stock projection: start with sellable on-hand, subtract commitments not yet netted, and add only distinct confirmed receipts at expected arrival. Exclude quarantine and do not count transfers at both nodes.
2. Set a reorder point of demand during lead time plus safety stock. For steady demand and sparse data, use a named buffer-days scenario. When daily demand is reasonably independent and lead time stable, a starting buffer is service factor × daily standard deviation × sqrt(lead-time days). For variable lead times, use historical lead-time demand percentiles or explicit delay scenarios instead.
3. Compare inventory position (sellable stock + open confirmed supply − uncovered commitments) with reorder point and check for a dated shortfall before any inbound receipt. Target demand through lead time plus review interval plus buffer; subtract position, then round positive needs to case pack and MOQ. For example, 10 units/day, 21 days lead time and 50 buffer yields a 260-unit trigger; a 7-day review cycle yields a 330-unit target.
4. Price each buy including landed costs and deposits; honor cash, capacity and shelf life. If constraints bind, prioritize expected margin at risk and compare split shipment, transfer and short-buy options. Capture the owner, order-by date and last safe ETA.

## Deliverable
Return a PO proposal and shortage calendar with assumptions, scenarios and approval blockers. Do not issue a purchase order or reserve carrier capacity without permission.

References: FBA stockout prevention operator playbook, Shopify ABC inventory analysis.
