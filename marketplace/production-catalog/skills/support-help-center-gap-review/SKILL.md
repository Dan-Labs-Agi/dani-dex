---
name: "Support Help Center Gap Review"
description: "Use support contacts and help searches to prioritize missing, stale or hard-to-find help center content with evidence and review owners."
---

# Support Help Center Gap Review

## When to use

Use to choose documentation improvements based on support demand. Use Support Help Center Article to write the chosen content.

## Inputs

Read signed-in help search analytics, help pages and tagged ticket reports, or ask for date-bounded exports and an article inventory. Get no-result and result-click fields if available, plus the count of eligible tickets.

## Steps

1. Set the time window and coverage. Remove repeat ticket IDs and separate duplicate searches if session data is available. Do not add search counts to ticket counts as if they were the same unit.
2. Group queries and tickets by the goal the customer could not complete. Retain common search vocabulary and a few sanitized examples.
3. Check existing articles. Mark each cluster as missing, stale or incomplete, discoverability, or not documentable because policy or product work must come first.
4. Rank by verified demand, impact and whether a document can help. Review low-volume high-impact items separately.
5. Recommend create, update, add synonyms or links, or route to product. Specify a before/after measure, a stable denominator and other changes to watch. Do not call a page view a deflected ticket.

## Output

`Customer goal | Distinct tickets / eligible tickets | Searches and zero-result count | Gap class | Recommended change | Owner | Measure`

Example: “Replace bank details: 19 of 310 eligible tickets; article exists but uses only ‘payout account’; test search synonyms before writing a duplicate.”

## Approvals and stop conditions

Do not publish, remove pages or change search settings. If search data is missing, label ticket-only priorities and list coverage. Do not expose identifiable quotes.

## Common failures

Counting one viral thread as broad demand, ranking gaps by page views alone, or writing around a product failure instead of routing it.

## Source and adaptation

The KCS v6 Practices Guide and a public Reddit helpdesk discussion about auditing repeat tier-one tickets informed the distinction between repeated contacts and work that self-service can actually solve.
