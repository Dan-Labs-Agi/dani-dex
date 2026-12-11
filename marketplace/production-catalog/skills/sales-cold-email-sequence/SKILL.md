---
name: "Sales Cold Email Sequence"
description: "Write plain-text, human-sounding B2B cold email sequences (3 to 6 touches) with strict word ceilings, banned AI-pattern checks, 4 reply triggers, non-repetitive follow-ups, and mandatory CAN-SPAM / GDPR deliverability and opt-out rules. Drafts only; never sends."
---

# Sales Cold Email Sequence

Write like one person sending a real note to another. Deliverability and list relevance carry 80% of the result; copy wins the last 20% by being short, plain text, specific, and easy to answer.

## When to use

- Designing a complete 3-to-6-touch cold email sequence for a sharp segment (<=50 accounts) or one researched prospect.
- Rewriting bloated, AI-sounding outreach templates into plain-text human emails.
- Auditing cold email drafts for spam triggers, banned filler phrases, and compliance issues.
- Not for single-touch general drafts (use Outreach Draft) or cross-channel suppression (use Multichannel Lead Follow-Up).

## Inputs

1. **Prospect and verified signal.** Role, company, and one dated public signal (or an honest role-problem fallback from Sales Signal Playbook).
2. **Offer and proof.** What the product changes, one confirmed proof point (if any), and the smallest yes (a question, a 1-page teardown, or a short call).
3. **Compliance details.** Real sender identity, company, opt-out handling, and jurisdiction (note EU/UK prospects for legitimate-interest check).

## Steps

1. Check **compliance and deliverability** first (these override style):
   - Truthful subject line: 2 to 5 lowercase/plain words; never fake `Re:` or `Fwd:`.
   - Real sender identity; never pose as a customer or mutual contact.
   - Plain text only: zero HTML formatting, zero bold/italics, zero bullet lists, zero headers, zero tracking pixels, zero attachments, and zero links in Email 1 (at most one link in later touches).
   - Valid physical address and working unsubscribe path required in the sending setup; any opt-out wording stops the sequence permanently.
   - For EU/UK prospects, confirm clear professional-role relevance (legitimate interest) before drafting; skip if relevance is weak.
2. Pick **one reply trigger** per email:
   - **Recognition:** name a real problem they live with in their own words.
   - **Curiosity gap:** share a real, verifiable finding you will actually deliver if they reply.
   - **Easy yes:** ask a low-friction question ("is this on your radar?" beats "can you do Thursday at 2?").
   - **Value drop:** offer a concrete, relevant asset (teardown, benchmark, checklist) with zero strings.
3. Draft the sequence (default 3 touches over 10-14 days; expand up to 6 touches over 14-28 days only when new angles exist):
   - **Touch 1 — Observation (25 to 45 words, hard ceiling 60 words):** 1 sentence on the verified signal, 1 sentence on the workload/gap it implies, 1 easy question. Do not pitch features.
   - **Touch 2 — New Angle (<=50 words, Day 3-5):** Completely new pain point or banked second signal. Never say "just following up" or recap Touch 1. One specific cost + one line on how you solve it + one direct question.
   - **Touch 3 — Specific Question or Value Drop (<=45 words, Day 7-10, optional in 4-6 touch plans):** One concrete question with 2-3 simple options, OR a free teardown/resource with no bigger ask than Touch 1.
   - **Final Touch — Clean Breakup (10 to 25 words, hard ceiling 30 words):** One human sentence closing the loop, optional line leaving the door open. Zero pitching, zero guilt trips.
4. Run the **banned-pattern scrub** on every draft before showing it. Delete or rewrite any occurrence of:
   - Em dashes, en dashes, or spaced hyphens between words.
   - Exclamation marks, parenthetical asides, ALL-CAPS, or spam phrases ("free money", "act now", "guarantee").
   - Clichés: "I hope this finds you well", "just following up", "circling back", "reaching out because", "just wanted to", "I'd love to", "worth a quick look/chat/call?", "picture this", "imagine if", "in today's...", "here's what I keep seeing", "game-changer", "let me know if you're interested", "no pressure", "are you the right person?".
   - Opening with "I" or "We", asking two questions in one email, or listing 3+ features.
5. Read each email out loud and delete every sentence the email still works without. Verify it fits on one phone screen.
6. List every factual claim or proof point the user must confirm before sending.

## Checks

- Word counts pass ceilings: Email 1 <=60 words, Email 2 <=50 words, Breakup <=30 words.
- Zero banned phrases, zero dashes between words, zero formatting/bullets, zero links in Email 1.
- Every follow-up adds a new angle or clean close, never asks for a bigger commitment than the prior touch.
- Subject lines are truthful and <=5 words.
- Every claim traces to supplied facts; unconfirmed claims are listed for user sign-off.

## Output

```
Target: <role> at <company>. Segment size: <=50. Trigger: <signal or honest role problem>.

Touch 1 (Day 1) — <N words>
Subject: <2-5 plain words>
<plain text body>

Touch 2 (Day 4) — <N words>
Subject: <2-5 plain words>
<plain text body>

Touch 3 (Day 9, Breakup) — <N words>
Subject: <2-5 plain words>
<plain text body>

Claims to confirm before sending
- <claim>: <source needed>

Compliance check: truthful subjects, plain text, zero Email-1 links, opt-out footer required in sender.
```

## Approvals and stop conditions

- Never send emails, configure mailboxes, or enroll contacts without explicit user approval.
- Stop if the user asks for fake `Re:` subjects, deceptive sender identities, or emailing opted-out contacts.
- Never send a follow-up to a prospect whose reply has not been read.

## Common failures

- Writing 150-word pitch paragraphs with bulleted feature lists and bold text.
- Using "just bumping this to the top of your inbox" as Touch 2.
- Pitching again inside the breakup email or adding fake rapport ("hope Q4 treats you well!").
- Asking for a 45-minute demo on Touch 4 after Touch 1 only asked a one-line question.
- Leaving open/click tracking pixels on, silently tanking inbox placement.

## Source and adaptation

Handcrafted for dani-dex, synthesizing cold email copywriting, word ceilings, banned AI patterns, and compliance rules from Sellbird (`ethanplusai/sellbird`), Cold Email OS, and Craig Hewitt (`TheCraigHewitt/sales-skills`). Written from scratch in dani-dex house format; shares no upstream text and implies no partnership or endorsement.
