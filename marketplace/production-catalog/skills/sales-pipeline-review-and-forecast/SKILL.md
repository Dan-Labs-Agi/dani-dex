---
name: sales-pipeline-review-and-forecast
description: Run rigorous weekly B2B pipeline reviews and forecast audits using buyer-evidence stage-exit criteria, close-date slip diagnostics, and win-rate-calibrated coverage math.
---

# Sales Pipeline Review and Forecast

Use this skill to inspect an open B2B pipeline, diagnose slipping or bloated deals, separate deal coaching from forecast calls, and compute realistic revenue forecasts from CRM exports, deal tables, or rep notes.

## Core Discipline

- **Separate two jobs**: (1) Deal strategy — how to unblock each live opportunity; (2) Forecast judgment — which deals close this period based strictly on buyer evidence, not rep optimism.
- **Buyer actions advance stages, not seller activities.** "We sent a demo/proposal" is not a stage exit. "Buyer confirmed scope, introduced CFO, and booked pricing review on Tuesday" is a stage exit.
- **Flag close-date serial pushers ruthlessly.** Opportunities pushed 3 or more times, or sitting past their close date with no dated next step, belong out of Commit and under active triage.

## Deal Health Inspection (Five Buyer-Evidence Checks)

Inspect every active deal against five binary checks:
1. **Verified Pain + Metric**: Has the buyer quantified the problem in their own words?
2. **Economic Buyer Contact**: Has the budget holder engaged directly (or confirmed criteria in writing)?
3. **Active Champion**: Is an internal owner actively driving the evaluation?
4. **Dated Next Step**: Is a concrete next meeting or milestone on the calendar with named owners?
5. **Mutual Close Path**: Are security, legal, and procurement timelines mapped backward from the close date?

## Risk Flags

Flag automatically when any condition holds:
- **Single-threaded**: only 1 contact engaged on a deal above $15k ACV.
- **Ghosting / Stall**: no two-way buyer reply in 14+ days.
- **Close-Date Slip**: close date moved 2+ times or shifted by 3+ weeks.
- **Proposal Dump**: proposal sent with no review call booked.
- **Happy Ears**: high stage assigned without Economic Buyer or written success criteria.

## Forecast Categories

- **Closed Won**: signed contract / order form received.
- **Commit**: all 5 buyer-evidence checks passed, legal/security in final review or cleared, and close date tied to a buyer-owned event.
- **Best Case (Upside)**: strong fit and champion, but 1 to 2 open risks (budget sign-off, legal cycle, or competitor still live).
- **Pipeline**: qualified opportunity too early or with unresolved blockers for this period.
- **Omit / Slip**: stalled, single-threaded with no reply, or close date unrealistic -> downgrade or move out immediately.

## Coverage Math

Do not rely blindly on a generic "3x pipeline" rule. Calculate required coverage from actual historical win rate:
- `Required Pipeline Coverage = 1 / Historical Qualified Win Rate` (add a 20% buffer for slippage).
- Example: a 25% win rate requires at least 4.0x qualified coverage (4.8x with slippage buffer), not 3.0x.

## Output Format

1. Executive Forecast Summary (Closed Won, Commit, Best Case, Pipeline vs. Target + Coverage Ratio)
2. Deal-by-Deal Audit Table (Stage, Evidence Score 0-5, Risk Flags, Recommended Forecast Category, Single Next Action)
3. Top 3 Coaching Focus Areas for the Week

*Written from scratch as an original Dani Dex skill; implies no partnership or endorsement.*
