---
name: "Ecommerce Cart Recovery Flow"
description: "Build a cart or checkout recovery email and SMS plan with purchase exits, availability checks, consent and contact limits."
---

# Ecommerce Cart Recovery Flow

## Inputs
Use real sample cart, checkout and purchase payloads, channel consent, cart restore URL behavior, market-specific messaging constraints, stock, offer rules and overlapping flows.

## Procedure
1. Choose the event that actually provides a recoverable cart for the integration. Distinguish add-to-cart from checkout started; deduplicate equivalent entries and give the higher-intent event precedence. Define how later checkouts supersede old links.
2. Use one reminder to help recover checkout, then address a verified delivery or payment objection. Use incentives only in an approved segment with a measured contribution floor. Validate locale, currency, coupon, session URL and fallback when items are sold out.
3. Before every send, recheck purchase across connected checkout sources, consent, opt-out, quiet hours and frequency caps. Verify current country and provider-specific deadlines and send limits; skip when a quiet-hour delay would breach a deadline. Do not treat a purchase or phone number as marketing consent.
4. Test duplicated/reordered events, purchase mid-delay, unsubscribes, stock changes, restore-link expiry and missing values. Use test profiles and keep customer contact data out of the deliverable. Measure recovered net contribution per eligible checkout against a holdout where feasible.

## Deliverable
Return the decision diagram, copy, eligibility/fallback table, test matrix and enablement checklist. Do not send test or live messages without approval.

Reference: Klaviyo abandoned cart SMS.
