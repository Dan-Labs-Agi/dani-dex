---
name: "Sales LinkedIn Outreach"
description: "Plan relationship-first LinkedIn outreach: pre-connect warm-up, connection notes under 300 characters (or blank when no real context exists), a 2-message post-connection flow with zero pitch on connect, substantive comments, and strict platform safety and opt-out rules."
---

# Sales LinkedIn Outreach

LinkedIn rewards familiarity and conversation, not cold pitches stuffed into a connection request. Warm up high-value prospects first, keep messages short and peer-to-peer, and treat every platform limit as a hard ceiling, not a target.

## When to use

- Planning LinkedIn warm-up, connection requests, and direct-message sequences for B2B prospects.
- Drafting substantive comments on a prospect's public posts before connecting.
- Coordinating LinkedIn touches alongside email (pair with Multichannel Lead Follow-Up for shared suppression).
- Not for mass-automating LinkedIn accounts or scraping private profiles.

## Inputs

1. **Prospect profile facts.** Public role, company, recent posts, job changes, company milestones, or mutual context supplied by the user or read in a signed-in browser tab.
2. **Offer context.** The problem solved and one natural conversation question.
3. **Weekly budget.** Current connection requests and messages already sent this week.

## Steps

1. State the **account-safety and ethics rules** upfront:
   - Automated LinkedIn bots violate LinkedIn's Terms of Service and risk account restriction; the user reviews and sends from their own real profile.
   - Stay well below conservative ceilings: <=20 connection requests/day (<=100/week), <=10 messages/day to new connections, <=50 profile views/day, during normal working hours.
   - Never use fake profiles, never scrape private data, and honor any decline across every channel (email included).
2. For high-value prospects, schedule a **2-week warm-up** before connecting:
   - Week 1: view profile, engage naturally with 1-2 relevant posts.
   - Week 2: leave one substantive comment (under 3 sentences: add a real observation or experience + one thoughtful question; never "Great post!").
   - Late Week 2: send the connection request once your name is familiar.
3. Decide **note vs no note** on the connection request:
   - Use **no note** when you have no specific shared context (blank requests often outperform generic notes).
   - Use a **personalized note (<300 characters)** only when you have a real, verifiable hook (a specific post, shared industry role, or confirmed mutual contact). Zero product pitch, zero links.
4. Draft the **post-connection 2-message flow**:
   - **Day 0 (accepted):** Do not pitch immediately. Optionally engage with a recent post.
   - **Day 1-2 (Message 1, <=60 words):** Brief thanks for connecting + one genuine observation or question about their work. Zero pitch, zero links, zero meeting asks.
   - **Day 4-5 (Message 2 — if they replied):** Answer naturally; introduce what you built only if their reply creates a real opening ("we built something for that exact step — want a quick look?").
   - **Day 4-5 (Message 2 — if no reply):** One gentle value-add (a relevant stat, short observation, or resource). No guilt trip.
5. **Stop after 2 unreplied LinkedIn messages.** Do not keep messaging on LinkedIn; if appropriate and not declined, hand off to email through Multichannel Lead Follow-Up.

## Checks

- Connection note is under 300 characters (or intentionally blank) with zero pitch.
- Message 1 contains zero links, zero product pitch, and zero calendar ask.
- Substantive comments add a concrete point and stay under 3 sentences.
- Planned daily/weekly volume stays inside conservative platform limits.
- Any decline or ignored thread after 2 messages triggers a clean stop.

## Output

```
Prospect: <name>, <role> at <company>. Hook: <verified post / milestone / role>.

Warm-up plan (optional for high-value accounts)
- Comment draft (<=3 sentences): <substantive comment>

Connection request
- Mode: <Blank | Personalized note (<N/300 chars)>
- Note: <text or none>

Post-connection messages
- Message 1 (Day 1-2, no pitch): <text>
- Message 2a (if replied with opening): <text>
- Message 2b (if no reply, value drop): <text>

Stop rule: Stop on LinkedIn after 2 unreplied messages or any decline (suppress across all channels).
```

## Approvals and stop conditions

- Drafts only; never sends connection requests, comments, or DMs without explicit user approval.
- Stop immediately if asked to run unattended LinkedIn automation, use a fake identity, or message someone who declined on email or LinkedIn.
- If asked by a prospect whether a message is automated, answer truthfully.

## Common failures

- Pitching inside the connection request ("I'd love to tell you about our AI platform...").
- Pitch-slapping within 60 seconds of a connection being accepted.
- Writing empty engagement comments ("Love this! So true!").
- Sending 4 or 5 unanswered LinkedIn DMs in a row.
- Hitting maximum daily limits in a single burst, triggering account restrictions.

## Source and adaptation

Handcrafted for dani-dex, drawing on LinkedIn outreach mechanics and safety guardrails from Sellbird (`ethanplusai/sellbird`) and Craig Hewitt (`TheCraigHewitt/sales-skills`). Written from scratch in dani-dex house format; shares no upstream text and implies no partnership or endorsement.
