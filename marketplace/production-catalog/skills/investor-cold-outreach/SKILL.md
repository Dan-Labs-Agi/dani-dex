---
name: "Investor Cold Outreach"
description: "Draft thesis-backed cold emails, short social DMs, and a three-touch follow-up ladder for VC partners and angels when no warm intro exists. Engineered for a 30-second partner inbox scan: under 120 words, one verified thesis hook, real traction first, no unsolicited deck attachment, and never sends."
---

# Investor Cold Outreach

Cold investor outreach works when it reads like a sharp peer-to-peer note from a builder who did their homework, and fails immediately when it reads like a mass-mailed pitch blast. This skill drafts high-signal cold messages and value-adding follow-ups for investors you cannot reach warmly.

## When to use

- Reaching a VC partner or angel when you have no credible warm intro path (check `warm-intro-mapping` first).
- Drafting a short cold email, X/LinkedIn DM, or a 3-touch follow-up sequence for a specific partner.
- Turning a partner's recent public thesis, essay, podcast, or investment into a tight reason to write.
- Not for B2B customer prospecting (use `outreach-draft`) or warm introduction requests (use `warm-intro-mapping`).

## Inputs

1. **Target investor.** Partner name, fund name, and at least one verified public thesis signal (a recent investment, blog post, podcast quote, or stated mandate — with source and date). Read via browser or user paste.
2. **Company facts pack.** One-line product description, 1 to 2 verified traction or team proof points, round size/stage, and whether a short teaser or demo clip is ready on request.
3. **Channel.** Cold email (default), X/LinkedIn DM, or follow-up after no reply.
4. **Exclusions.** Any investor who publicly states they do not accept cold outreach, or who holds a competing portfolio company.

## Steps

1. **Verify eligibility first.** Confirm the partner invests at your stage, check size, and geography, has no direct portfolio conflict, and does not state "no cold pitches" on their public page. If disqualified, flag and stop.
2. **Find one concrete thesis hook.** Anchor the opening line in one specific, verifiable fact about this partner: a non-competing portfolio company they led, a thesis post they wrote, or a specific problem they publicly asked founders to build for. If no specific hook exists, write an honest mandate-fit opener instead of fake flattery.
3. **Draft the four-beat cold email (80 to 120 words total):**
   - **Subject (3 to 6 words, plain, no hype):** `<Company> — <1-metric proof or category>` (for example: `Acme — $42k MRR in workflow QA`).
   - **Beat 1 — Thesis hook (1 sentence):** Why you are writing to this exact partner.
   - **Beat 2 — What you built + traction (2 sentences):** Plain-English product definition + your strongest verified numbers (revenue, growth rate, retention, waitlist, or notable team/customer proof).
   - **Beat 3 — Why now / wedge (1 sentence):** The non-obvious insight or timing advantage.
   - **Beat 4 — Low-friction ask (1 sentence):** Ask permission to send a 2-page memo or book a 15-minute call. Do not attach a 20MB deck unsolicited.
4. **Write the short DM variant (40 to 65 words).** Strip to hook, one-line product + proof, and one yes/no ask ("Worth sending a 3-slide teaser?").
5. **Draft the three-touch follow-up ladder (for non-responders, spaced 4 to 5 business days apart):**
   - **Follow-up 1 (Day +5, <= 50 words):** Reply in-thread with one new proof point (a new customer, revenue jump, shipped launch, or 45-second product demo link). Never write "just bumping this".
   - **Follow-up 2 (Day +11, <= 50 words):** Share a different angle (a concise customer quote, cohort stat, or market insight tied to their thesis) and repeat the small ask.
   - **Follow-up 3 (Day +18, <= 40 words):** Clean close-the-loop note ("Assuming timing is not right for this round — happy to add you to quarterly updates if useful, otherwise I will leave your inbox alone.").
6. **List every claim to confirm.** Every number, customer reference, and investor thesis citation must be checked by the founder before sending.

## Checks

- **Length:** Cold email 80 to 120 words, subject 3 to 6 words; DM 40 to 65 words; follow-ups under 50 words.
- **No unsolicited attachments:** Never tell the founder to attach a full deck cold unless the investor explicitly asks for decks in their submission instructions.
- **Zero fake urgency or flattery:** No "round closing Friday" unless literally true with signed commitments, and no "big fan of your inspiring career".
- **Single clear ask:** Exactly one ask per message.
- **Fact discipline:** Every metric matches the founder's facts pack; every partner reference cites a real source and date.

## Output

```
Target: <Partner Name>, <Fund> | Channel: <Email / DM>
Thesis hook: <fact> (source: <page/post>, checked <date>)
Conflict check: <Clear / Verify / Conflicted>

### Cold Email
Subject: <3-6 words>

<80-120 word body>

### Short DM Variant (X / LinkedIn)
<40-65 word body>

### Three-Touch Follow-Up Ladder (reply in-thread)
- **Day +5 (New proof):** <under 50 words>
- **Day +11 (Second angle):** <under 50 words>
- **Day +18 (Clean close):** <under 40 words>

Claims to confirm before sending
- "<claim>": <verify source and current figure>
```

## Approvals and stop conditions

- Never send emails, DMs, or form submissions, and never add investors to automated blast sequences.
- Never guess or scrape personal phone numbers or private email addresses.
- Stop if the target investor explicitly states they do not take cold outreach or backs a direct competitor.

## Common failures

- Sending a 400-word life story before stating what the product does or what traction exists.
- Writing "just checking in" or "bumping this to the top of your inbox" on follow-ups.
- Using fake scarcity ("only $200k left in the round") that partners easily verify and remember negatively.
- Pitching an associate or partner who invests in a completely different stage or sector.
- Copying the same generic template to 200 investors with zero thesis connection.

## Sources and craft

Synthesised from NFX cold-outreach benchmarks (nfx.com), Y Combinator Seed Fundraising Guide (ycombinator.com/library), Startup Project cold email norms (startupproject.org), and founder-shared outreach teardowns on r/startups and r/venturecapital. Original instructions written for dani-dex.
