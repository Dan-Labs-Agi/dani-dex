---
name: revops-win-loss-and-funnel-audit
description: Run B2B win/loss analysis, CRM stage-conversion and sales-velocity audits, and SaaS unit-economics diagnostics (CAC payback, LTV:CAC, magic number) to pinpoint revenue bottlenecks.
---

# RevOps Win-Loss and Funnel Audit

Use this skill to diagnose where a B2B revenue engine is leaking deals, run structured buyer win/loss interviews, and calculate sales velocity and GTM unit economics from CRM exports and financial summaries. Compute every rate from raw counts and never invent missing metrics (`[MISSING DATA]`).

## Core Principles

- **Never rely on rep-entered CRM loss reasons alone.** Reps overwhelmingly select "Price" or "Timing" when the real buyer reason was weak discovery, missing champion, or unclear ROI. Pair CRM data with direct buyer win/loss interviews.
- **Fix the single biggest bottleneck first.** Lifting the weakest stage conversion by 10 points beats tweaking 6 stages at once.
- **Segment everything before averaging.** Blended win rates hide huge differences between Inbound vs. Outbound, SMB vs. Mid-Market, and Founder vs. Rep deals.

## 1. Sales Velocity & Funnel Conversion Audit

Compute across each segment (Inbound, Outbound, Referral, Partner) and stage:
- **Sales Velocity Formula**: `(Qualified Opps x Avg ACV x Win Rate) / Avg Sales Cycle (days)`
- **Stage-to-Stage Conversion Rates**: identify the sharpest drop-off stage and average days spent in each stage (won vs. lost deals).
- **No-Decision Share**: percentage of closed-lost deals lost to status quo / ghosting vs. a named competitor.
- **Discount Distribution**: average discount % on won deals vs. lost deals (tests whether discounting actually improves win rate).

## 2. GTM Unit Economics Diagnostics (When Financials Supplied)

- **CAC**: `(Sales + Marketing Spend in Period) / New Customers Acquired`
- **CAC Payback (Months)**: `CAC / (Avg Monthly MRR x Gross Margin %)`
- **LTV:CAC**: `(Avg ACV x Gross Margin % / Annual Logo Churn Rate) / CAC`
- **Net Revenue Retention (NRR)**: `(Starting ARR + Expansion - Contraction - Churn) / Starting ARR`
- **SaaS Magic Number**: `(Net New ARR in Quarter x 4) / Prior Quarter S&M Spend`

## 3. Direct Buyer Win/Loss Interview Guide (15 Minutes)

Run on 5 recent Closed-Won and 5 recent Closed-Lost deals per quarter (ideally conducted by a founder, PMM, or RevOps — not the closing rep):
1. "What originally triggered your search?"
2. "Who else did you seriously evaluate, and how did we compare?"
3. "What was the single deciding factor in your final choice?"
4. "Where did our sales process feel helpful vs. frustrating?"
5. "If you could change one thing about our product, pricing, or onboarding, what would it be?"

## Output Format

1. Funnel Conversion & Sales Velocity Table (by Segment and Stage, with Bottleneck Highlighted)
2. Unit Economics Summary (computed strictly from supplied inputs, flagging `[MISSING DATA]`)
3. Win/Loss Pattern Synthesis (Top 3 Win Drivers, Top 3 Loss Drivers, Competitor Trends)
4. Prioritized 90-Day GTM Fix Plan (Top 3 Experiments with Target Metric and Owner)

*Written from scratch as an original Dani Dex skill; implies no partnership or endorsement.*
