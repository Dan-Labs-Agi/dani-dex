---
name: "Sales Signal Playbook"
description: "Turn verified buying signals (hiring, funding, tech gaps, tool stack, local search rank) into plain, non-creepy first lines for outreach. Ranks competing signals, enforces freshness cutoffs, picks one signal per touch, and falls back honestly when no signal exists."
---

# Sales Signal Playbook

Relevance at the moment of need decides whether outreach gets read. State the verified signal plainly in the first sentence as an observation, connect it to the workload it implies, and never claim more than the signal proves.

## When to use

- Turning account research notes into the opening hook of a cold email, social message, or follow-up.
- Deciding which signal wins when an account shows several triggers at once.
- Auditing outreach drafts for fake flattery, stale triggers, or creepy dossier stacking.
- Not for full sequence design or qualification scoring; use Sales Cold Email Sequence or Sales Lead Qualification for those.

## Inputs

1. **Account signals.** Dated public facts from research notes or an Account Brief (job posts, funding announcements, site/stack observations, search-rank snapshots).
2. **Offer angle.** The specific workload, cost, or gap the user's product removes.
3. **Touch number.** Whether this is Touch 1 or a later follow-up (later touches use a banked second signal, never repeat Touch 1).

## Steps

1. Verify every signal has a concrete source and date. Drop any claim without one.
2. Apply freshness cutoffs before selecting a signal:
   - **Job posting:** live and posted within 60 days. Older than 60 days -> speak to the function ("building out growth"), never "your new opening". No date -> never say "just posted".
   - **Funding round:** announced within 18 months (peak buying window: 60 to 90 days post-raise). Older than 18 months -> do not use as a timing hook.
   - **Local search / map rank:** checked within 30 days, with the exact search phrase and city/location recorded.
   - **Tech stack / site gap:** verified on the live site today.
3. Rank competing signals by actionability and pick **exactly one** for this touch:
   `hiring > recent funding > visible tech gap > existing tool integration > local search rank > role/industry problem`.
   Bank secondary signals for Touch 2. Never stack two or three signals in one opener.
4. Translate the winning signal into an implication (the workload behind the fact), never flattery:
   - **Hiring:** cite the exact posted title; point to the workload while the seat is open. Never guess salary, headcount, or why someone left.
   - **Funding:** point to the operational pressure the raise creates (scaling pipeline, compliance, hiring), never "congrats on the round". Never assume round size or investors beyond the public fact.
   - **Tech gap / stack:** reference at most one tool and only when it is load-bearing (integration or clear missing step). Never recite their full stack.
   - **Local search rank:** state the exact query and search location ("when searching '<phrase>' from <city>, you appeared 14th"), never "you rank #14". Skip rank pitches if they already hold a top-3 map slot.
5. If no verified signal exists, use an honest role-or-industry problem observation instead of fake personalization.
6. Pair the opening observation with one short question the recipient can answer in a single line.

## Checks

- Exactly one signal is used in the opener; any others are banked for follow-up.
- Every specific fact traces directly to a dated source; zero invented numbers, roles, or inside knowledge.
- No flattery openers ("congrats on...", "impressed by...", "love what you're building").
- No surveillance tone (never listing multiple open roles or multiple detected scripts).
- A wrong specific is replaced by an honest, verified general observation.

## Output

```
Account: <company>. Recipient role: <role>. Touch: <1 | 2>.
Selected signal: <type> — "<exact verified fact>" (source: <url/page>, dated <date>)
Banked signals (for later touches): <list or none>

Opening line (observation -> workload):
<1-2 plain sentences>

Question:
<1 direct question>

Rejected signals / notes:
- <signal>: <reason dropped, e.g., stale >60d or unverified>
```

## Approvals and stop conditions

- Prepares signal-to-hook mappings only; never sends messages or scrapes private data.
- Stop and flag if the user asks to imply inside knowledge ("heard your team is struggling") or cite an unverified metric.
- If all signals are stale or unverified, say so plainly and output the honest role-problem fallback.

## Common failures

- Stacking hiring + funding + tech stack into one paragraph that reads like a background check.
- Writing "Congrats on the Series A!" like every other vendor in their inbox that week.
- Citing a 5-month-old evergreen job post as "just posted".
- Claiming a local business "is losing thousands a month on SEO" without knowing their traffic.
- Paraphrasing a job title in a way that changes seniority.

## Source and adaptation

Handcrafted for dani-dex, drawing on signal-based outreach principles from Sellbird (`ethanplusai/sellbird`) and B2B outbound practitioners. Written from scratch in dani-dex house format; shares no upstream text and implies no partnership or endorsement.
