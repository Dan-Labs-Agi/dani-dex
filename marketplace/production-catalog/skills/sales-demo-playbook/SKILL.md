---
name: "Sales Demo Playbook"
description: "Build a buyer-specific, outcome-led B2B sales demo using the 5-Act Upside-Down structure: contextual pain recap, highest-value payoff shown first, matched customer proof, tailored workflow walkthroughs with 2-minute check-ins, and a concrete next-step close. Never a generic feature tour."
---

# Sales Demo Playbook

A sales demo is not a product tour. Buyers remember the moment they see their own costly problem solved; show the payoff first, tie every click to a pain the buyer confirmed in discovery, and pause every two minutes to keep it a conversation.

## When to use

- Planning a tailored product demo after discovery for a specific buyer and buying committee.
- Converting a generic feature-dump walkthrough into an outcome-driven demo script.
- Tailoring the same product demo for different personas in the room (executive vs operator vs technical evaluator).
- Not for cold outreach or first-call discovery (use Sales Discovery Call first if no pain has been confirmed).

## Inputs

1. **Confirmed buyer pains.** Exact words, metrics, and workarounds captured in discovery notes or transcripts (top 2 to 3 problems max).
2. **Attendees and roles.** Who is in the room (Economic Buyer, Champion, Technical Evaluator, End User) and what each cares about.
3. **Product capabilities and proof.** The exact workflows to show, realistic sample data, and 1 to 2 verified customer stories matching the buyer's industry or size.

## Steps

1. Check **discovery readiness** first: if you do not have at least 2 buyer-confirmed pains, open the call with 10 minutes of focused discovery before sharing your screen. Never run a blind demo.
2. Map each attendee to the one thing they must see to say yes (exec -> business metric & rollout risk; operator -> daily time saved; technical -> security, integrations, permissions).
3. Structure the demo using the **5-Act Upside-Down Demo**:
   - **Act 1 — Contextual Recap (3 to 5 min, no screen share yet):** Recap the 2 to 3 pains in the buyer's own words, confirm what has changed since discovery, and agree on the 3 outcomes this demo must prove.
   - **Act 2 — Upside-Down Payoff (5 to 8 min):** Start at the finish line. Show the single highest-value outcome first (the dashboard, automated result, or solved bottleneck) so attention peaks early instead of buried at minute 38.
   - **Act 3 — Matched Proof (2 min):** Share one brief, verified customer example from a similar role/stage (problem -> change -> concrete outcome). Skip if no verified proof exists; never fabricate one.
   - **Act 4 — Solve Stated Pains (15 to 20 min):** Walk through ONLY the 2 to 3 workflows tied to stated pains, using the `Tell -> Show -> Confirm` loop:
     - *Tell:* link back to their exact pain ("You mentioned ops spends 4 hours every Monday reconciling X...").
     - *Show:* 90 seconds of clean, focused click-path (no clicking through settings menus nobody asked about).
     - *Confirm:* stop and ask a check-in question ("How does that compare to how your team handles it today?"). Never talk more than 2 minutes straight without a buyer check-in.
   - **Act 5 — Concrete Next Steps (5 to 8 min):** Stop sharing early enough to ask what landed, surface any technical/commercial blockers, review pricing/rollout if appropriate, and book the exact next milestone (pilot, security review, Economic Buyer call, or Mutual Action Plan).
4. List **features intentionally left out** (parking lot) so the rep resists showing irrelevant bells and whistles.
5. Prepare 2 **backup plans** for live-demo friction (offline screenshots/video clip if staging lags, and a clean pivot if a surprise executive joins with only 15 minutes).

## Checks

- Every workflow shown maps 1-to-1 to a buyer-stated pain from discovery.
- Highest-value payoff appears within the first 10 minutes (Act 2), not at the end.
- Rep monologue never exceeds 2 minutes without a planned check-in question.
- Customer proof points are real and user-confirmed; zero fabricated logos or metrics.
- Final 5 to 8 minutes are protected for blockers and a dated next step.

## Output

```
Demo Plan: <company> (<duration>). Attendees: <name — role — what they care about>.
Confirmed pains to solve: 1) <pain>  2) <pain>  3) <pain>

5-Act Run of Show
- Act 1 — Recap & agenda (0-4 min): <exact recap points + confirmation question>
- Act 2 — Upside-down payoff (4-10 min): <exact screen/outcome to show first>
- Act 3 — Proof point (10-12 min): <verified story or "omit — no confirmed match">
- Act 4 — Workflows (12-28 min):
  1. <pain> -> <90-sec click path> -> Check-in: "<question>"
  2. <pain> -> <90-sec click path> -> Check-in: "<question>"
- Act 5 — Next steps & blockers (28-35 min): <target next milestone + date>

Parking lot (do NOT show unless asked): <irrelevant features>
Surprise 15-min executive cut: <Act 1 + Act 2 + Act 5 only>
```

## Approvals and stop conditions

- Prepares the demo script and run-of-show only; never modifies live product environments or sends calendar invites without approval.
- Stop and warn the user if there are zero confirmed discovery pains — recommend a 10-minute discovery gate first.

## Common failures

- Starting with 12 slides of company history and investor logos before showing anything relevant.
- Running a chronological "harbor tour" of every navigation tab while the buyer checks Slack.
- Talking for 18 minutes straight without asking a single question.
- Running out of time at minute 29 and yelling "I'll email you the next steps!" as people drop off.
- Showing a feature the buyer never asked for and accidentally creating a new objection.

## Source and adaptation

Handcrafted for dani-dex, drawing on Gong Labs' 5-Act Upside-Down Demo research, Craig Hewitt (`TheCraigHewitt/sales-skills`), and Doris-Labs (`Doris-Labs/sales-skills`). Written from scratch in dani-dex house format; shares no upstream text and implies no partnership or endorsement.
