---
name: "Merchant Feed Audit"
description: "Diagnose Shopify or channel product feed disapprovals by matching variant identity, price, availability and landing-page data to Merchant Center diagnostics."
---

# Merchant Feed Audit

## Inputs
Use the diagnostic export, submitted product rows, market/language/currency, canonical landing and variant URLs, rendered structured data, checkout and recent sync logs. Treat missing evidence as unresolved.

## Procedure
1. Join by merchant item ID and variant; keep item group ID, region, currency and destination distinct. Group failures by rule, feed source and affected offers. Separate listing rejections from account warnings.
2. Sample a failed row and a healthy peer. Compare feed to rendered landing and checkout for selected variant, actual price, sale date, currency, stock and shipping entitlement. Check whether redirects, localization or cache serve a different offer. Compare GTIN, brand and MPN to supplier evidence, not a generated ID.
3. Trace each discrepancy to its first incorrect source: product data, market settings, transformation, sync lag, crawl or checkout. Repair upstream, not by manual feed overrides that the next sync will erase. Record old/new source values and blast radius.
4. Verify repaired rows and one control in each affected market. Record check time and diagnostic state after processing. Request review only after the root cause and representative items are verified and the user approves.

## Deliverable
Return an issue table (item, symptom, proof, owner, fix, verification) and launch blockers. Do not change live prices, feed settings or account status without approval.

Reference: Google Merchant Center product data specification.
