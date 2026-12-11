---
name: "Term Sheet Negotiation"
description: "Compare one or multiple competing term sheets side by side across economics, control, and future-round terms, triage clauses into Must-Fix vs Tradeable vs Standard, build a leverage-aware negotiation strategy, and draft founder counter-proposal emails and counsel checklists. Not legal advice."
---

# Term Sheet Negotiation

Headline valuation is only half of a term sheet; control terms, liquidation preferences, option pool size, and exclusivity traps can easily outweigh a 10% valuation difference. This skill gives founders a structured side-by-side comparison, a clear negotiation priority list, and calm, crisp counter-proposal drafts to review with counsel.

## When to use

- You received one term sheet and want to separate market-standard clauses from non-standard traps before negotiating.
- You have two or more competing term sheets (or a SAFE vs priced round offer) and need an apples-to-apples comparison.
- Preparing negotiation talking points, counter-proposal emails, and a focused question list for startup counsel.
- Not for reading a single SAFE's basic math from scratch (pair with `dilution-and-cap-table` and `seed-terms`).

## Inputs

1. **Term sheet text or summary.** Pasted text or workspace file for each offer (Offer A, Offer B, etc.). Never invent missing clauses; mark omitted terms as `Not stated — ask`.
2. **Cap table context.** Current ownership, existing SAFEs, and target raise amount (or output from `dilution-and-cap-table`).
3. **Leverage state.** Whether you have competing term sheets, late-stage partner meetings in flight, or a single offer, plus current runway in months.
4. **Investor reputation notes.** Any reverse-reference findings on the lead partner (from `diligence-and-references`).

## Steps

1. **Build the side-by-side comparison matrix** across three buckets:
   - **Economics:** Headline pre-money, post-close option pool %, effective pre-money, investment amount, post-money ownership, liquidation preference (standard: `1x non-participating`), anti-dilution (standard: `broad-based weighted average`; red flag: `full ratchet`), dividends (standard: `non-cumulative, only if declared`), and legal fee cap (typical seed/A: `$25k-$50k`, payable only at close).
   - **Control:** Board composition (standard seed: 2 founders + 1 investor, or 2 founders + 1 investor + 1 mutually agreed independent at Series A; red flag: investor board control at seed), protective provisions (standard: major corporate actions; red flag: operational vetoes on hiring or routine budgets), founder vesting reset (red flag: full 4-year restart with no credit for time served), drag-along threshold, and pay-to-play.
   - **Future-round & Process:** Pro-rata rights (standard: major investors only, 1x pro-rata; red flag: `super pro-rata`), MFN clauses, exclusivity / no-shop window (standard: `21 to 30 days`; red flag: `45-60+ days` or unilateral extensions), and exploding deadlines (under 48 to 72 hours).
2. **Triage every non-standard clause into three buckets:**
   - **Must-Fix (Walk-away or hard pushback):** Participating preferred, >1x liquidation preference, full ratchet anti-dilution, investor-controlled board at seed, cumulative accruing dividends, full founder vesting reset, or operational vetoes.
   - **Tradeable (Negotiate cleanly):** Headline valuation vs option pool size (use a real 12-to-18-month hiring plan to argue the pool down from 15% to 10%), pro-rata threshold, legal fee cap, no-shop duration (compress to 21-30 days), and information rights cadence.
   - **Standard (Accept without friction):** 1x non-participating preferred, broad-based weighted average anti-dilution, standard NVCA protective provisions, standard ROFR/co-sale.
3. **Map the negotiation sequence based on real leverage:**
   - **If competing offers exist:** Never lie about an offer or share another fund's confidential term sheet verbatim; communicate clearly that you have competing interest and give all live funds a fair, synchronized decision window (typically 3 to 5 business days).
   - **If single offer:** Pick your top 2 to 3 highest-impact asks (do not redline 15 minor items at once), anchor each ask in market standard or a hiring budget, and negotiate directly with the partner on a call before sending written redlines.
   - **Exploding deadlines:** Push back politely — serious long-term partners allow 3 to 5 business days to review with co-founders and counsel.
4. **Draft the founder counter-proposal email (<= 150 words)** and **counsel review checklist.** Keep tone collaborative, firm, and concise: express genuine excitement to partner, list the exact 2 to 3 points to align on, and propose a 15-minute call to close them out.

## Checks

- Every term in the comparison matrix comes directly from the pasted term sheets; unstated terms are marked `Not stated — ask`.
- Effective pre-money (after option-pool shuffle) is compared alongside headline valuation.
- Counter-proposal limits asks to the highest-impact 2 to 4 items rather than a laundry list.
- Explicit disclaimer is included: negotiation prep only, not legal advice; never sign a term sheet (especially the binding no-shop and expense clauses) without startup counsel review.
- No advice to fabricate competing offers or fake deadlines.

## Output

```
# Term Sheet Comparison & Negotiation Plan

## 1. Side-by-Side Matrix
| Term | Standard Benchmark | Offer A (<Fund>) | Offer B (<Fund>) | Risk / Note |
| --- | --- | --- | --- | --- |

## 2. Clause Triage
- **Must-Fix:** <clause + why + market standard counter>
- **Tradeable:** <clause + evidence to anchor the counter (e.g., hiring plan for option pool)>
- **Standard (Accept):** <summary>

## 3. Negotiation Strategy & Sequence
1. <step 1 — counsel review before responding>
2. <step 2 — partner call talking points>
3. <step 3 — synchronized timeline if other funds are live>

## 4. Draft Counter-Proposal Email (Review with Counsel First)
Subject: <Company> — thrilled to move forward, 3 quick items to align on

<100-150 word collaborative, firm draft>

## 5. Questions for Startup Counsel
- <specific legal checks before signing>

*Note: Negotiation preparation only — not legal advice. Have qualified startup counsel review all binding and non-binding terms before signing.*
```

## Approvals and stop conditions

- Never send counter-proposals, sign documents, or agree to exclusivity on the founder's behalf.
- Remind the founder that no-shop (exclusivity) and confidentiality/expense clauses in a term sheet are typically legally binding even when the rest of the term sheet is non-binding.
- Stop if the user only provides a headline valuation with no other terms; ask for the full term sheet text before giving a sign-off recommendation.

## Common failures

- Optimizing for a slightly higher headline valuation while accepting participating preferred, a bloated 20% option pool, or a bad board structure.
- Sending an adversarial 20-item redline over email instead of aligning on the top 3 issues in a 15-minute partner call.
- Signing a 60-day no-shop before checking whether the investor has completed key diligence.
- Bluffing about a fake competing term sheet — venture is a small market and caught bluffs kill deals.
- Negotiating without an actual 18-month hiring plan to defend a smaller option pool.

## Sources and craft

Synthesised from NVCA Model Term Sheet standards (nvca.org), Y Combinator Series A Term Sheet Guide (ycombinator.com/library), Deckmetric Term Sheet Comparison System (deckmetric.com), and Carta term sheet benchmarks (carta.com). Original instructions written for dani-dex.
