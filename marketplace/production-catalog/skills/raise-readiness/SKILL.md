---
name: "Raise Readiness"
description: "Decide whether to raise now, wait for specific milestones, or bootstrap, then lock the raise plan: target amount, 18-to-24-month runway math, implied post-money valuation, SAFE vs priced round choice, dilution budget, process mode, and a six-week batch calendar. Use before writing a deck or contacting investors."
---

# Raise Readiness

Raising too early, raising the wrong amount, or running an unbatched process kills more rounds than weak pitch decks. This skill forces an honest go/no-go decision and turns it into a dated operating plan before any investor hears from you.

## When to use

- Deciding whether to raise venture capital now, wait for a concrete milestone, or stay bootstrapped.
- Sizing a pre-seed, seed, or Series A round and setting a realistic dilution budget and valuation band.
- Choosing between a post-money SAFE, a convertible note, and a priced equity round.
- Building a tight six-week batch fundraising calendar and assigning one founder as raise lead.
- Not for building a 36-month operating model (use `seed-model`) or a detailed cap-table waterfall (use `dilution-and-cap-table`).

## Inputs

1. **Current state.** Cash on hand, monthly gross burn, monthly net burn, monthly revenue (MRR/ARR) and last three months of growth, current runway in months, and team size. Read from workspace files if present; else ask the user to paste.
2. **Traction and proof points.** Active users, paying customers, retention or renewal numbers, signed LOIs or pilots, and key product milestones shipped. Unknowns stay `TBD`.
3. **Founder alignment.** Each founder's willingness to take dilution, timeline preference, and whether the business targets a venture-scale outcome.
4. **Prior capital.** Existing SAFEs (caps, discounts, post-money vs pre-money), convertible notes, or priced rounds already on the cap table.

## Steps

1. **Run the three-way raise decision.** Evaluate the company against four gates and return one verdict: **Raise now**, **Not yet (hit milestone gates first)**, or **Do not raise venture capital**:
   - **Runway gate:** Under 6 months of runway with no path to default-alive means raising from weakness; target starting a raise with 9 to 12 months of runway left.
   - **Proof gate:** Does the company have the evidence typical for the target round (pre-seed: sharp problem, credible team, working product or early design partners; seed: clear pull, early repeatable usage or revenue; Series A: repeatable GTM, strong retention, clear unit economics)?
   - **Venture-scale gate:** Can this reach a outcome large enough to return a fund, or does bootstrapping / revenue-based financing / grants (`credits-triage`) fit better?
   - **Founder gate:** Are co-founders aligned on taking institutional capital and who owns the raise full-time?
2. **Size the raise from milestones, not vanity.** Work backward from the next value-inflection point (typically 18 to 24 months of runway, including a 20% buffer for slower-than-expected closing or hiring):
   - `Target Raise = (Planned Monthly Net Burn x Target Runway Months) x 1.2 - Existing Cash Reserve Kept`
   - Sanity-check dilution: median pre-seed dilution runs 10% to 15%, median seed dilution runs 15% to 22%, and Series A runs 15% to 20% (Carta benchmarks).
   - Compute the implied post-money valuation band: `Implied Post-Money = Target Raise / Target Dilution`. If current traction cannot defend that valuation, lower the raise amount or hit a milestone first.
3. **Choose the instrument.** Compare paths explicitly:
   - **Post-money SAFE:** Default for pre-seed and smaller seed rounds when speed and low legal cost matter. Warn that multiple stacked post-money SAFEs dilute founders directly before the Series A lead prices the round.
   - **Priced equity round:** Default for institutional seed ($3M+) and Series A when a lead sets price, governance, board structure, and pro-rata terms.
   - **Non-dilutive bridge:** Grants, cloud credits, or revenue prepayments when 2 to 4 months of extra runway unlocks a dramatically better valuation.
4. **Pick the process mode and owner.** Choose one:
   - **Active sprint (default when raising):** One founder owns the raise full-time for 6 to 8 weeks; co-founders protect product and customers.
   - **Hybrid:** Warm-up coffees with 10 to 15 target leads 8 to 12 weeks before launching a formal sprint.
   - **Passive / opportunistic:** Only when default-alive and waiting for inbound conviction; never let passive talks drift into half-hearted pitching.
5. **Lay out the six-week batch calendar:**
   - **T-4 to T-2 (Prep):** Lock facts file, investor narrative memo, deck, model, data room Tier 1/2, and 60 to 100 researched investors split into Tier 3 (practice/calibration), Tier 2 (strong fits), and Tier 1 (dream leads).
   - **T-2 to T-1 (Warm-up):** Request warm intros for Tier 3 and Tier 2 first; run 5 to 8 practice calls to fix narrative cracks before touching Tier 1.
   - **T0 to T+2 (Parallel Sprint):** Stack 15 to 25 first meetings into two dense weeks so investors move on the same timeline and create genuine momentum.
   - **T+2 to T+4 (Partner Meetings & Diligence):** Convert top interest into partner pitches, stage-gated diligence, and reference prep.
   - **T+4 to T+6 (Term Sheets & Close):** Compare offers side-by-side, run reverse references on leads, negotiate key terms with counsel, and close wires.

## Checks

- Verdict is explicitly one of **Raise now**, **Not yet**, or **Do not raise**, backed by stated numbers rather than encouragement.
- Every financial number comes from user inputs or workspace files; missing numbers are marked `TBD`, never guessed.
- Implied post-money valuation (`Raise / Target Dilution`) is shown alongside prior SAFE overhang if any exists.
- One named founder owns the raise; never split full-time fundraising across all founders simultaneously.
- Batching rule is preserved: Tier 3 calibration calls come before Tier 1 dream leads.

## Output

```
Verdict: <Raise now | Not yet | Do not raise>
Why: <two to three sentences anchored in runway, proof, and venture fit>

Raise Sizing
- Target raise: <amount or TBD> (covers <months> months to <named milestone>)
- Target dilution band: <low%> to <high%>
- Implied post-money range: <low> to <high>
- Prior SAFE / note overhang: <amount and cap, or none / TBD>
- Recommended instrument: <Post-money SAFE | Priced round | Non-dilutive first> — <one-line reason>

Process & Ownership
- Mode: <Active sprint | Hybrid | Passive>
- Raise lead: <founder name or TBD> | Product/ops shield: <co-founder or TBD>
- Milestone gates before launch (if Not yet): <2 to 3 measurable gates with target dates>

Six-Week Batch Calendar
- T-4 to T-2: <prep deliverables>
- T-2 to T-1: <warm intro & Tier 3 calibration plan>
- T0 to T+2: <parallel first-meeting sprint>
- T+2 to T+4: <partner pitches & diligence>
- T+4 to T+6: <term sheet comparison & close>

Open gaps to confirm
- <missing number or founder decision>
```

## Approvals and stop conditions

- Never send emails, create calendar invites, or commit to valuation terms on the user's behalf.
- Not legal, tax, or securities advice; flag instrument and securities compliance questions for startup counsel.
- Stop and ask before sizing a round if cash, burn, and target milestone are all missing.

## Common failures

- Starting a raise with 2 to 3 months of runway left and losing all negotiation leverage.
- Pitching Tier 1 dream leads first while the story is still unpolished.
- Picking a headline raise number without checking what `Raise / 20%` implies for valuation.
- Ignoring existing post-money SAFE dilution when planning a priced round.
- Letting both co-founders stop shipping product for three months during a dragged-out raise.

## Sources and craft

Synthesised from public startup fundraising frameworks including Y Combinator's Seed and Series A Guides (ycombinator.com/library), NFX Fundraising Manual (nfx.com), Carta stage dilution benchmarks (carta.com), and Kalibrio Fundraising OS (github.com/kalibrio/fundraising-os). Original instructions written for dani-dex.
