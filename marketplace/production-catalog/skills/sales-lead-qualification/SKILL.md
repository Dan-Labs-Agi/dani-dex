---
name: "Sales Lead Qualification"
description: "Qualify leads and active deals with a two-tier system: fast BANT + 10-point ICP screening for inbound/outbound leads, and full MEDDPICC scoring for mid-market and enterprise opportunities. Marks every unknown as an explicit deal risk and lists exact disqualifiers."
---

# Sales Lead Qualification

Qualification exists to protect selling time. Screen top-of-funnel leads fast with BANT and a 10-point ICP score, then qualify active multi-stakeholder opportunities with MEDDPICC where every blank field is a risk, not a neutral state.

## When to use

- Scoring a new lead or batch of prospects before investing in multi-touch outreach.
- Auditing an active deal before a forecast call, proposal, or executive review.
- Deciding whether to pursue, nurture, or disqualify an opportunity.
- Not for researching a company from scratch; run Account Brief first when company facts are missing.

## Inputs

1. **Mode.** `Lead screen` (BANT + 10-point ICP) or `Deal audit` (MEDDPICC).
2. **Offer and ICP.** Minimum deal thresholds, target titles, industry/size bounds, and hard disqualifiers.
3. **Evidence.** Call notes, transcripts, email threads, CRM notes, or public account research.

## Steps

1. Check **hard disqualifiers** first: below minimum company size/budget floor, outside serviceable industry/geography, no reachable contact, deeply entrenched competitor with zero switching trigger, or explicit opt-out. If any apply, mark `Disqualified` with the evidence and stop.
2. For **Lead screen**, evaluate BANT using observed evidence only:
   - **Budget:** funding stage, company size, relevant hiring, or stated spend.
   - **Authority:** decision-maker (C-suite, VP, Director, Head of, Founder) vs internal champion/influencer (Manager, Lead).
   - **Need:** documented pain, stack gap, or active initiative.
   - **Timeline:** active evaluation, deadline, or vendor contract renewal.
3. Score the lead out of 10:
   - Title match (0-3): exact ICP = 3, adjacent = 2, tangential = 1, none = 0.
   - Company fit (0-3): industry + size = 3, one match = 2, adjacent = 1, none = 0.
   - Engagement / timing signal (0-2): active pain/post/trigger = 2, moderate activity = 1, none = 0.
   - Reachability (0-2): verified business contact path = 2, single channel only = 1, none = 0.
   Assign tier: `8-10` High priority (personal outreach), `5-7` Medium (standard batch), `3-4` Low (nurture only), `0-2` Skip.
4. For **Deal audit**, score every **MEDDPICC** dimension from 0 (unknown/missing) to 3 (buyer-confirmed with evidence):
   - **M — Metrics:** quantified business impact the buyer agreed to measure.
   - **E — Economic Buyer:** named person with final budget sign-off, and whether you have direct access.
   - **D — Decision Criteria:** technical, commercial, and security criteria the buyer uses to compare options.
   - **D — Decision Process:** exact steps, owners, and dates from today to signed contract.
   - **P — Paper Process:** legal, procurement, infosec, and vendor-onboarding steps and lead times.
   - **I — Identify Pain:** explicit, costly pain tied to a business consequence (not a nice-to-have).
   - **C — Champion:** person with power, influence, and personal stake who sells internally when you are not in the room (tested, not assumed).
   - **C — Competition:** named alternatives including status quo / do-nothing / build-in-house.
5. Flag every MEDDPICC dimension scored 0 or 1 as an explicit deal risk and write one concrete verification question or next action to close each gap.
6. Give a clear verdict: `Pursue`, `Qualify further` (name the blocking gaps), `Nurture` (with re-engage trigger), or `Disqualify`.

## Checks

- Every score cites a specific quote, note, or dated public fact; zero points awarded on assumptions.
- An untested friendly contact is labeled `Coach`, never `Champion`.
- Missing Economic Buyer access or unknown Paper Process is always flagged as a forecast risk.
- A numeric score is never presented as a win-probability percentage.
- "Not now" with a real future date is routed to dated nurture, not marked dead without a reason.

## Output

```
Qualification: <company / deal>. Mode: <Lead screen | Deal audit>. Date: <date>.
Verdict: <Pursue | Qualify further | Nurture | Disqualify> — Score: <X/10 or X/24>.

Disqualifier check: <none found | disqualified because ...>

Scorecard
| Dimension | Score | Evidence (dated / quoted) | Gap / Risk |

Blocking gaps and next actions
1. <dimension>: <exact question or step to verify before advancing>
```

## Approvals and stop conditions

- Does not update CRM fields, forecast categories, or send messages without user approval.
- Stop and ask once if the user has not provided minimum ICP thresholds or deal notes.
- Do not fabricate buyer budget, authority, or champion status to make a pipeline look healthier.

## Common failures

- Calling a helpful end user a "Champion" before they have ever introduced the Economic Buyer or shared internal criteria.
- Ignoring Paper Process (security review, legal redlines) until the last week of the quarter.
- Treating "no evidence found" as a neutral middle score instead of 0 / unknown.
- Listing "none" under Competition when "do nothing / spreadsheets" is the real competitor.
- Keeping an unservable lead in the pipeline because the contact was polite.

## Source and adaptation

Handcrafted for dani-dex, synthesizing BANT/ICP scoring from Sellbird (`ethanplusai/sellbird`) and MEDDPICC enterprise qualification practices (`qa-aman/claude-skills`, `zubair-trabzada/ai-sales-team-claude`, Andy Whyte). Written from scratch in dani-dex house format; shares no upstream text and implies no partnership or endorsement.
