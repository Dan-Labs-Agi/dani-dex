---
name: "Dilution and Cap Table"
description: "Model multi-SAFE stacking, post-money SAFE conversion, pre-money vs post-money option pool shuffles, priced-round share price, multi-round founder dilution through Series A/B, and exit waterfalls with explicit formulas and verifiable arithmetic. Not legal or tax advice."
---

# Dilution and Cap Table

Stacked post-money SAFEs, option-pool shuffles, and liquidation preferences routinely cost founders 5% to 15% more ownership than they expected from a headline valuation. This skill runs transparent, line-by-line cap table math and exit waterfalls so founders see the exact impact before signing anything.

## When to use

- Modeling how multiple SAFEs (with different valuation caps, discounts, or MFN clauses) stack and convert into a priced equity round.
- Calculating the real effect of an option-pool top-up ("option pool shuffle") on effective pre-money valuation and founder dilution.
- Projecting founder and early-employee ownership across Pre-Seed, Seed, and Series A rounds.
- Building an exit waterfall comparing 1x non-participating preferred vs participating preferred or stacked preferences across exit values.
- Not for reading legal prose in a pasted term sheet for red-flag clauses (use `seed-terms` or `term-sheet-negotiation`).

## Inputs

1. **Current cap table.** Common shares (per founder), issued options/RSUs, unallocated option pool shares, and any existing preferred shares. Read from workspace CSV/JSON if available; else ask the user to paste.
2. **Existing convertibles.** For each SAFE or convertible note: investment amount, post-money vs pre-money SAFE type, valuation cap, discount rate (if any), and interest rate/maturity (for notes).
3. **Proposed round.** New investment amount, headline pre-money or post-money valuation, and target post-closing unallocated option pool percentage (for example, 10% or 15% post-close).
4. **Exit scenarios (optional).** Three to five exit prices (for example: downside 1x capital raised, modest, base, upside) for waterfall modeling.

## Steps

1. **Audit inputs and state every assumption explicitly.** Verify total current fully diluted shares (`Founders + Issued Options + Unallocated Pool + Existing Preferred`). Flag any missing number as `TBD` before computing.
2. **Compute post-money SAFE stacking (YC standard mechanics):**
   - For each post-money SAFE `i` with investment `I_i` and valuation cap `Cap_i`, its implied ownership slice before the priced round new money is `S_i = I_i / Cap_i` (or `I_i / (Priced_Pre_Money x (1 - discount))` when the discount beats the cap — use whichever gives the SAFE holder the lower share price and higher share count).
   - Total SAFE ownership before new money dilution is `S_total = sum(S_i)`. Show clearly that under YC post-money SAFEs, SAFE holders do **not** dilute each other — all stacked SAFE dilution comes straight out of existing common holders (founders) before the new Series A investors come in.
3. **Compute the priced-round conversion and option-pool shuffle:**
   - **New investor ownership:** `New_Investor_% = New_Money / Post_Money` (where `Post_Money = Pre_Money + New_Money`).
   - **Option-pool shuffle:** When a term sheet requires a post-closing unallocated option pool of `Pool_%` carved out of the pre-money valuation, the **effective pre-money** paid for existing holders is reduced by the new pool shares added before closing. Show both **headline pre-money** and **effective pre-money** side by side.
   - **Iterative / closed-form share count:** Compute Company Capitalization, Safe Preferred shares per SAFE, Pool top-up shares, Priced Round share price (`Pre_Money / Company_Capitalization`), and New Investor shares. Verify every percentage sums to 100.00% within rounding tolerance.
4. **Build the pro-forma cap table and dilution walk.** Show pre-round shares & %, post-SAFE / pre-new-money %, and post-closing shares, price per share, and % for every stakeholder group (each founder, employees/pool, each SAFE tranche, new lead/co-investors).
5. **Run the exit waterfall (when requested or when liquidation terms are non-standard).** Across 3 to 5 exit values, calculate payout per share class under:
   - **1x Non-Participating Preferred (standard):** Preferred takes the greater of `1x invested capital` or `as-converted common share % x exit price`.
   - **Participating Preferred ("double dip") or >1x multiple:** Preferred takes its liquidation preference first, then participates pro-rata in remaining proceeds (capped or uncapped). Show the exact dollar difference to founders at each exit value.
6. **Run sensitivity checks.** Show at least two quick comparisons (for example: 10% vs 15% option pool, or raising $1.5M vs $2.5M on a $10M cap) so the founder sees which lever moves ownership most.

## Checks

- Every formula is shown and verifiable with basic arithmetic; percentages in every cap table column sum to 100.00% (+/- 0.01% rounding).
- Post-money SAFE vs pre-money SAFE mechanics are never conflated.
- Both **headline pre-money** and **effective pre-money** (after option-pool top-up) are stated explicitly.
- Disclaimer is included: modeling tool for founder clarity, not legal, accounting, or tax advice; counsel must verify final closing spreadsheets.
- No invented share counts, caps, or valuation terms.

## Output

```
# Pro-Forma Cap Table & Dilution Model
Round: <stage, amount, headline pre/post-money, target post-close pool %>
Effective Pre-Money (after pool top-up): <amount> | Share Price: <$ / share>

## 1. SAFE Conversion Summary
| SAFE Tranche | Invested | Cap / Discount | Conversion Basis | Shares Issued | Post-Close % |
| --- | --- | --- | --- | --- | --- |

## 2. Pro-Forma Cap Table
| Stakeholder | Pre-Round Shares | Pre-Round % | Post-Round Shares | Post-Round % | Dilution (pp) |
| --- | --- | --- | --- | --- | --- |
| Total | <N> | 100.00% | <N> | 100.00% | — |

## 3. Sensitivity Comparison
| Scenario | Founder Combined % | Effective Pre-Money | Notes |
| --- | --- | --- | --- |

## 4. Exit Waterfall (Founder Payouts)
| Exit Value | 1x Non-Participating | Proposed / Alt Terms | Founder Dollar Delta |
| --- | --- | --- | --- |

## Counsel Verification Checklist
- <items for startup counsel to confirm in final closing docs>
*Note: Financial modeling only — not legal, accounting, or tax advice.*
```

## Approvals and stop conditions

- Never modify official cap table platforms, execute SAFEs, or file securities notices.
- Always include the not-legal/tax-advice note and flag counsel review before signing.
- Stop and ask if current share counts or SAFE cap/post-money vs pre-money status are missing rather than assuming defaults silently.

## Common failures

- Treating stacked post-money SAFEs as if they dilute each other instead of diluting founders 100%.
- Ignoring the option-pool shuffle and thinking a "$10M pre-money with a 15% post-close pool" values the existing company at $10M.
- Forgetting accrued interest on convertible notes when computing conversion shares.
- Mixing up pre-money and post-money valuation caps on older SAFEs.
- Comparing term sheets by headline valuation alone without checking liquidation preference waterfalls.

## Sources and craft

Synthesised from Y Combinator Post-Money SAFE User Guide (ycombinator.com/documents), Carta cap table and option-pool guides (carta.com), and IR Kit SAFE conversion mechanics (github.com/howieyoung/ir-kit). Original instructions written for dani-dex.
