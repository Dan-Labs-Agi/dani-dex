---
name: "Investor List and Targeting"
description: "Build a thesis-matched target investor list of 40-to-80 funds and angels segmented into Tier 1 (dream leads), Tier 2 (strong fits), and Tier 3 (calibration), verifying fund size, check size, stage, lead vs. follow behavior, dry powder, and portfolio conflicts."
---

# Investor List and Targeting

Most failed raises die from targeting errors, not bad products: pitching growth funds at pre-seed, pitching follow-on funds when you need a lead, or pitching a partner whose fund is out of dry powder or holds a direct competitor. Tight targeting cuts wasted meetings by 60%+.

## When to use

- Starting a raise and building a 40-to-80-name target investor CRM before requesting warm intros.
- Pruning a bloated, untargeted spreadsheet of 200 generic VC names.
- Expanding a stalled pipeline mid-raise with sharper thesis fits.

## Inputs

- Round stage, target raise size, desired lead check size, and geography.
- Industry vertical, business model (B2B SaaS, AI infra, fintech, consumer, hardware), and current traction.
- Existing investors, advisors, or angels who can refer or co-invest.

## Steps

1. **Apply the 6-Point Investor Fit Filter to every candidate:**
   - **Stage & Check Size Match:** Confirm typical initial check covers 50–70% of your round (for a Lead) or fits your follow-on allocation.
   - **Fund Size Math:** Check ownership math—a $500M fund needs $1B+ outcomes and rarely leads $1.5M pre-seed rounds unless it has a dedicated seed program; a $30M micro-VC cannot lead a $12M Series A.
   - **Lead vs. Follow Behavior:** Explicitly tag each investor as **Lead**, **Co-Lead**, or **Follow-Only**. Never burn Week 1 pitching follow-only funds before securing a lead.
   - **Specific Partner Thesis (Firm ≠ Partner):** Name the exact partner who covers your category and verify at least one recent deal, essay, or podcast in your space.
   - **Fund Vintage & Activity:** Check whether the fund raised capital in the last 3 years and announced new deals in the last 6–12 months (avoid zombie funds).
   - **Portfolio Conflict Check:** Scan their active portfolio for direct competitors; mark conflicts `EXCLUDE` immediately.
2. **Segment into 3 Execution Tiers:**
   - **Tier 1 (15–20 Dream Leads):** Exact thesis fit, right check size, active partner, strong founder reputation—pitch in **Batch 2** after your pitch is calibrated, or right when momentum peaks.
   - **Tier 2 (20–30 Strong Fits):** Solid lead/co-lead candidates and high-conviction specialists—pitch in **Batch 1/2** to build early term-sheet momentum.
   - **Tier 3 (10–20 Calibration & Strategic Angels):** Friendly angels, operator funds, and smaller checks—pitch first to sharpen your Q&A and collect early soft-circle commitments.
3. **Assign Entry Path per Investor:**
   - Tag each row with `Warm-Founder`, `Warm-CoInvestor`, `Warm-Operator`, or `Cold-Thesis`, then hand off warm paths to `warm-intro-mapping` and cold hooks to `investor-cold-outreach`.

## Output

1. **Targeting Criteria Summary** (target check size, fund size band, lead/follow split, excluded conflict keywords).
2. **Structured Investor Target Table** (Firm, Specific Partner, Tier 1/2/3, Lead/Follow, Typical Check, Stage, Verified Thesis Hook + Source/Date, Portfolio Conflict Check, Recommended Entry Path).
3. **Batch Launch Sequence** (Week 1 Calibration → Week 2–3 Core Leads → Week 4–5 Expansion).

## Approvals and stop conditions

- Never invent partner names, fund sizes, or recent investments; mark unverified fields as `[VERIFY]` with the exact public source (firm site, Crunchbase, OpenVC, NFX Signal, SEC Form D) to check.
- Never include a firm with a clear direct portfolio competitor in Tier 1 or Tier 2.

## Common failures

- **Targeting firms instead of partners:** Listing "Sequoia" without naming the specific partner who leads your vertical.
- **Pitching follow-only investors first:** Collecting 10 "I'm in once you have a lead" responses that waste 3 weeks.
- **Ignoring fund vintage:** Pitching funds whose deployment period ended 18 months ago.

## Sources and craft

- Synthesizes NFX Signal targeting rules, OpenVC investor-fit filters, YC Series A investor-list methodology, and Stripe fundraising pipeline guidance.
