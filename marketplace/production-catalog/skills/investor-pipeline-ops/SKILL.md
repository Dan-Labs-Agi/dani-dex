---
name: "Investor Pipeline Ops"
description: "Run a disciplined, batch-driven investor CRM and weekly fundraising cadence: tier investors (practice vs dream leads), track eight pipeline stages, enforce 24-hour follow-up SLAs, diagnose funnel drop-off from conversion rates, and draft crisp follow-ups or graceful decline responses. Never sends messages."
---

# Investor Pipeline Ops

Fundraising momentum is an operations problem as much as a story problem. Running a clean, batch-driven pipeline prevents warm threads from going stale, surfaces where the pitch is leaking, and keeps multiple investors on the same decision clock.

## When to use

- Setting up or auditing an active fundraising CRM / pipeline tracker in a workspace file (CSV, TSV, or Markdown).
- Sorting target investors into Tier 3 (calibration), Tier 2 (strong fits), and Tier 1 (dream leads) before batching outreach.
- Running a weekly fundraising review: finding stale threads, computing weighted commitments, diagnosing funnel bottlenecks, and drafting next-step replies.
- Handling investor passes gracefully while converting good passes into referrals.
- Not for initial investor discovery (use `seed-investors`) or first cold outreach drafts (use `investor-cold-outreach`).

## Inputs

1. **Current pipeline.** Existing spreadsheet, CSV, Markdown table, or meeting notes with investor names, funds, stages, last touch dates, and notes. If none exists, create a clean template from the user's target list.
2. **Round goal.** Target raise amount, target close date, and lead vs follow check requirements.
3. **Recent call notes.** Objections heard, requested follow-up materials, and verbal or written soft circles.

## Steps

1. **Enforce the eight-stage pipeline schema.** Normalize every investor thread into one clear stage:
   - `1-Research` -> `2-Intro-Requested` -> `3-Contacted` -> `4-First-Meeting` -> `5-Partner-Deep-Dive` -> `6-Diligence` -> `7-Term-Sheet` -> `8-Closed` (or `Passed` / `Parked`).
   - Track per row: Partner, Fund, Tier (1/2/3), Lead or Follow, Target Check, Warm Intro Path, Stage, Last Touch Date, Next Action, Owner, Key Objection, and Probability Weight (only weight `Partner-Deep-Dive` 15%, `Diligence` 35%, `Term-Sheet` 75%, `Signed` 100%; never count "loved the pitch" as a commitment).
2. **Apply the three-tier batching rule:**
   - **Tier 3 (Calibration, 8 to 12 investors):** Contact first to pressure-test the narrative, deck, and objections in live calls.
   - **Tier 2 (Strong fits, 20 to 30 investors):** Launch next once objections are sharp; builds early soft circles and lead options.
   - **Tier 1 (Dream leads, 10 to 15 investors):** Pitch once the story is tight and parallel momentum exists.
3. **Enforce the 24-hour follow-up SLA and staleness rules:**
   - Every meeting gets a thank-you + promised answers within 24 hours.
   - Any active thread untouched for 5 business days (in `First-Meeting` through `Diligence`) is flagged **STALE** with a concrete unblock action.
   - Any investor who cancels or no-shows twice gets one direct reschedule or a polite "park for now" note.
4. **Diagnose funnel conversion bottlenecks.** Calculate conversion rates across stages and name the single highest-leverage fix:
   - **Low intro/reply rate (<20% warm, <10% cold):** Targeting mismatch, weak hook, or wrong partner/stage.
   - **High first meetings, low second meetings (<30%):** Narrative or traction gap — review the top 3 recurring objections from call notes and tighten the memo/deck before pitching more Tier 1 funds.
   - **Stalled in diligence:** Slow data turnaround, inconsistent metrics, or unprepped references (switch to `diligence-and-references`).
   - **Many followers, no lead:** Stop spending time on small follow-on checks until a lead commits; focus 80% of calendar slots on lead-capable funds.
5. **Draft stage-appropriate follow-ups and graceful pass replies:**
   - **Post-meeting follow-up (<= 100 words):** Answer the exact 1 to 2 open questions from the call, attach or reference only the promised artifact, and confirm the next step and date.
   - **Graceful pass reply (<= 60 words):** Thank them cleanly, never argue with a pass, ask one concise feedback question if rapport was strong, ask "Anyone else in your network who invests at this stage you would recommend?", and offer quarterly updates.

## Checks

- Every active thread has one owner, one next action, and a last-touch date.
- Weighted pipeline never inflates early enthusiasm ("great chat") into committed dollars.
- Lead-capable funds are clearly separated from follow-on funds and angels.
- Funnel diagnosis points to one concrete bottleneck backed by the pipeline's actual stage counts.
- All drafted follow-ups and pass replies stay short, honest, and free of invented urgency.

## Output

```
# Weekly Fundraising Ops Review (<Date>)
Target raise: <amount> | Committed (signed): <amount> | Weighted active pipeline: <amount>

## Funnel Snapshot
| Stage | Count | Lead-Capable | Conversion from Prior |
| --- | --- | --- | --- |

## Bottleneck Diagnosis
- Primary leak: <stage transition and concrete cause>
- Top 3 recurring objections this week: <ranked list>
- One change before next week's batch: <action>

## Action Queue (Next 48 Hours)
| Priority | Partner & Fund | Stage | Issue / SLA | Next Action |
| --- | --- | --- | --- | --- |

## Drafted Messages (Founder to Review & Send)
### <Partner Name> (<Fund>) — <Post-Meeting / Stale Nudge / Pass Referral>
Subject: <subject>
<short draft>
```

## Approvals and stop conditions

- Never send emails, update external CRMs, or schedule calendar invites on the founder's behalf.
- Never represent a verbal "very interested" as a committed check in any summary or investor communication.
- Stop if the pipeline has fewer than 3 records and ask the user to paste their current investor list or call notes first.

## Common failures

- Running serial 1-by-1 investor meetings over four months instead of parallel two-week batches.
- Spending weeks chasing follow-on angels while nobody is willing to lead and price the round.
- Arguing with a passed investor instead of thanking them cleanly and asking for a referral.
- Letting 7 to 10 days pass before answering a partner's follow-up question.
- Counting "let me know when you have a lead" as pipeline commitment.

## Sources and craft

Synthesised from Stripe's startup fundraising pipeline guide (stripe.com), NFX Fundraising Manual (nfx.com), DocSend seed funnel benchmarks (docsend.com), and Kalibrio Fundraising OS pipeline operations (github.com/kalibrio/fundraising-os). Original instructions written for dani-dex.
