---
name: "Amazon Sponsored Products Audit"
description: "Find wasted or capped Amazon Sponsored Products spend using search term and placement reports, SKU contribution and mature attribution windows."
---

# Amazon Sponsored Products Audit

## Inputs
Use the marketplace, campaign, search term, advertised product and placement reports, promoted SKU availability, retail offer status, and pre-ad contribution by ASIN. Confirm attribution rules and cutoff with provided exports or the console.

## Procedure
1. Align dates and currency, and distinguish the targeted keyword, the shopper query and product targets. Keep different report levels separate to avoid double counting. Separate branded, category, competitor and irrelevant traffic.
2. Calculate ACoS = spend / attributed sales, and TACoS = spend / total Amazon sales on the same ASIN, date and revenue basis where possible. Flag zero-sales rows as no attributed sales, not 0% ACoS. Compare ACoS to contribution margin before ads on a compatible revenue basis; show uncertainty if mix or refunds differ.
3. Queue irrelevant queries for scoped negatives; check term match and campaign coverage so a broad negative does not block profitable traffic. Move repeat converting terms into a controlled exact test where it improves budget control. Require enough mature clicks/spend against the target CPA before penalizing otherwise relevant terms.
4. Compare placements within comparable campaign goals; check offer eligibility, inventory and retail economics before raising bids. Write each change with scope, reason, effective date, capped exposure, observation window and reversal condition.

## Deliverable
Return a reviewed bulk-action draft, including current/proposed bid, negatives, justification and follow-up. Do not upload or apply it without approval.

References: Amazon Sponsored Products, Amazon fee and fulfillment estimates.
