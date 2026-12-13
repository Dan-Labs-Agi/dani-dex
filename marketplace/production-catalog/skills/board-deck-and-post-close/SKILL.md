---
name: "Board Deck and Post-Close"
description: "Close a funding round cleanly and run high-leverage quarterly board meetings: 14-day post-close checklist (signatures, wire tracker, cap table, introducer thank-yous, warm pass notes) and a structured 10-slide board pre-read focused on headline KPIs, cash runway, and one to two strategic decisions to debate."
---

# Board Deck and Post-Close

Signing a term sheet is not the finish line — wires still have to land, introducers deserve thank-yous, passed Tier 1 investors should stay warm for the next round, and your new board needs a clear operating rhythm. This skill handles both the 14-day round close and quarterly board decks that turn board meetings into useful working sessions instead of status theater.

## When to use

- Immediately after signing a term sheet or closing SAFEs to execute a clean 14-day close without dropping wires, legal filings, or relationships.
- Preparing a quarterly board deck, pre-read memo, and meeting agenda for seed or Series A investors.
- Turning raw monthly metrics and product updates into a tight board package sent 48 hours ahead of the meeting.
- Not for monthly email investor updates (use `seed-updates`) or term sheet negotiation (use `term-sheet-negotiation`).

## Inputs

1. **Mode.** Either **Post-Close Checklist** (closing a round) or **Quarterly Board Package** (board deck + agenda).
2. **Round close details (for Post-Close).** Investor list with committed amounts, signed status, wire status, introducers who helped, and Tier 1 passed investors to keep warm.
3. **Quarter metrics & decisions (for Board Package).** Cash balance, monthly net burn, runway months, headline KPIs (actual vs plan for the quarter), top wins, top misses, hiring plan, and 1 to 2 real strategic decisions where you want the board's judgment. Read from workspace files or user paste.

## Steps

### Mode A: 14-Day Post-Close Execution

1. **Build the signature and wire tracker.** Track every investor row: `Investor / Entity`, `Amount`, `Docs Sent`, `Docs Signed`, `Wire Instructions Sent`, `Wire Received`, `Date Landed`. Remind the founder that a round is not closed until cash settles in the company bank account.
2. **Run the legal and ops close checklist (with counsel):**
   - Update official cap table and issue stock certificates / signed SAFE copies to every investor.
   - Confirm securities filings (Form D / state blue-sky filings in the US) with startup counsel within required deadlines.
   - Trigger a fresh 409A valuation (if a priced round closed) before granting new employee options.
   - Add new investors to the monthly update distribution list (`seed-updates`).
3. **Draft closing communications (3 short notes, founder sends):**
   - **Introducer thank-you (<= 60 words):** Thank every founder, angel, or advisor who made an intro, share the outcome, and close the loop.
   - **Warm pass note to Tier 1 passes (<= 75 words):** Brief, zero-snark note ("Wanted to close the loop — we wrapped up our <round> led by <lead if public>. Appreciate the time you spent with us; happy to keep you on quarterly updates for the next chapter.").
   - **Team announcement (<= 120 words):** What the raise unlocks, the 18-month mission, and a clear reminder that funding is fuel, not victory.

### Mode B: Quarterly Board Package (Send 48 Hours Ahead)

1. **Structure the 10-slide board pre-read (all status lives in the pre-read so 70% of meeting time goes to debate):**
   - **Slide 1 — Executive TL;DR (Traffic Light):** Green / Yellow / Red status on Growth, Product, Cash, and Team; top 3 wins; top 3 misses; and the 1 to 2 decisions on today's agenda.
   - **Slide 2 — KPI Scoreboard (Actual vs Plan):** Quarter actuals vs plan, QoQ change, and YoY change for the 5 to 7 metrics that run the business (ARR/MRR, Net New ARR, Retention/NRR, Gross Margin, CAC Payback, Active Usage).
   - **Slide 3 — Cash, Burn & Runway:** Starting cash, ending cash, average monthly net burn, zero-cash date, and variance vs budget.
   - **Slide 4 — Product & Engineering:** What shipped vs promised last quarter, adoption evidence, and next-quarter top 3 bets.
   - **Slide 5 — Go-To-Market & Pipeline:** Acquisition channels working vs stalling, funnel conversion, ACV/cycle trends, and notable customer wins and churns (with real churn reasons).
   - **Slide 6 — Team & Hiring:** Current headcount vs plan, critical open roles, and any leadership gaps.
   - **Slides 7 & 8 — Deep-Dive Strategic Debate (1 to 2 topics only):** Frame one real hard decision (pricing shift, enterprise move, channel bet, burn pace): context, 2 to 3 concrete options with tradeoffs, and the founder's recommendation.
   - **Slide 9 — Risks & Mitigations:** Top 3 risks that could break the plan in the next two quarters and what early warning signal you are watching.
   - **Slide 10 — Specific Board Asks & Housekeeping:** Exact intros, candidate closes, or formal board consents (option grants, budget approval) needed.
2. **Design the 90-minute meeting agenda:**
   - `00-10 min`: Quick questions on the pre-read (do **not** read slides 1-6 aloud).
   - `10-20 min`: Cash, plan variance, and top misses.
   - `20-75 min`: Deep-dive debate on the 1 to 2 strategic decisions.
   - `75-85 min`: Specific board asks and owner assignments.
   - `85-90 min`: Formal consents / closed session (if applicable).

## Checks

- Every metric in the board deck shows **Actual vs Plan** and a clear time period; no vanity charts without denominators.
- Misses and churn reasons are stated plainly — never hide bad news until cash is low.
- At least 60% to 70% of the board meeting agenda is dedicated to forward-looking strategic debate, not backward-looking slide reading.
- Post-close checklist reminds the founder to confirm Form D / securities filings and 409A valuation with counsel.
- No invented cash balances, investor names, or closing dates.

## Output

```
# <Post-Close Plan | Q<N> <Year> Board Package> — <Company>

## (Mode A) Wire & Close Tracker
| Investor | Amount | Docs Signed | Wire Landed | Notes |
| --- | --- | --- | --- | --- |

## (Mode A) 14-Day Close Checklist + Draft Notes
- [ ] Cap table updated & copies sent
- [ ] Counsel confirmed securities filings & 409A
- [ ] Introducer thank-you notes (drafts attached)
- [ ] Warm pass notes to Tier 1 passes (drafts attached)

---

## (Mode B) 10-Slide Board Pre-Read Outline
### Slide 1: Executive TL;DR (<Green/Yellow/Red>)
...
### Slide 2: KPI Scoreboard (Actual vs Plan)
| Metric | Q<N> Actual | Q<N> Plan | Variance | QoQ |
| --- | --- | --- | --- | --- |
...
### Slides 7-8: Strategic Debate — <Decision Title>
- Options & tradeoffs: ...
- Founder recommendation: ...

## 90-Minute Board Agenda
- 00-10 min: Pre-read Q&A
...

## Claims & Numbers to Confirm Before Sending
- <item>
```

## Approvals and stop conditions

- Never send emails, wire instructions, board packets, or public funding announcements automatically.
- Remind the founder never to announce a round publicly before wires land and lead investors approve the wording.
- Not legal or tax advice; securities filings, board consents, and 409A valuations require startup counsel and a qualified valuation provider.

## Common failures

- Announcing the round on social media before wires have actually settled in the bank.
- Sending the board deck two hours before the meeting and spending 75 minutes reading historical slides aloud.
- Hiding missed targets or churn from the board until two quarters later when trust collapses.
- Ghosting introducers and Tier 1 passed investors after closing instead of building goodwill for the next round.
- Forgetting to run a new 409A valuation after a priced round before issuing employee option grants.

## Sources and craft

Synthesised from Sequoia Capital board-meeting playbooks (sequoiacap.com), First Round Review board deck guides (review.firstround.com), Y Combinator post-close checklists (ycombinator.com/library), and IR Kit board pack structures (github.com/howieyoung/ir-kit). Original instructions written for dani-dex.
