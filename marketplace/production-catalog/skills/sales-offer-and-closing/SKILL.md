---
name: "Sales Offer and Closing"
description: "Match sales offers and closing mechanics to a prospect's engagement level (Curious, Interested, Ready, Urgent), structure primary/entry/proof offers, handle early pricing questions directly, and convert interested replies into booked meetings within 2 to 3 exchanges."
---

# Sales Offer and Closing

Earn the right to ask. Never pitch a full offer in a cold first touch; match the offer to the buyer's observed engagement, answer pricing questions straight, and convert warm replies into a concrete next step in two to three short exchanges.

## When to use

- Designing a product's primary offer, low-friction entry offer, and proof offer before launching outreach.
- Turning an interested reply into a booked call, trial signup, or pilot without sounding pushy or vague.
- Answering "What's the price?" on an early reply without dodging or losing qualification.
- Not for handling pushback or skepticism (use Sales Objection Handling) or enterprise contract redlines (use Sales Deal Negotiation and MAP).

## Inputs

1. **Product and pricing facts.** Primary offer, entry offer (free trial, pilot, audit), proof offer (sample report, teardown, ROI estimate), confirmed pricing tiers, and booking link or availability.
2. **Buyer thread.** The prospect's latest reply and prior context so engagement level is judged from real words.
3. **Who takes the meeting.** Confirmed owner, duration (15-20 min), and timezone.

## Steps

1. Classify the prospect's **engagement level** from their actual reply:
   - **Curious** (asked a brief question, clicked/replied lightly): answer directly + soft next step ("Happy to walk you through it if useful").
   - **Interested** (named a pain point or asked how a workflow works): share one relevant proof point + propose a short call.
   - **Ready** (asked about pricing, timeline, or next steps): present the specific offer + direct booking mechanic.
   - **Urgent** (stated deadline, vendor replacement, active incident): move fast with clear scope and same-week slots.
   If none of these happened, stay in the conversation-starting phase; do not pitch.
2. When building or refining an offer, define four concrete fields:
   - **What they get:** exact deliverable or access (never vague "value").
   - **What it costs:** exact price, time commitment, or "free".
   - **Risk reversal:** no-card trial, month-to-month, or bounded pilot.
   - **Exact next mechanic:** click a link, pick a slot, or reply yes.
3. Choose the **closing mechanic** that fits the buyer:
   - **Calendar link:** best for self-serve / high-velocity buyers; state exact duration ("15 minutes") and say "grab time" — never "book a demo".
   - **2 to 3 specific time slots:** best for high-touch replies; include day, time, and timezone within the same week.
   - **Executive preference:** best for C-suite ("What does your week look like for 15 minutes?").
   - **No-call self-serve:** best when a free trial or sandbox lets the product prove itself first.
4. When the prospect asks **"What's the price?"**:
   - Give a real number or range immediately — never dodge.
   - Add one line of context ("Plans start at $X/mo; most teams your size use the Y tier").
   - Pivot to one qualifying question ("To give an exact number, how many seats/workflows are you running?").
   - Offer the entry/trial path if one exists.
5. Keep every reply-to-meeting message under **80 words**, answer any question AND propose the next step in the same reply, and never send more than 3 unreplied follow-ups in an active thread (after initial interest goes quiet, send at most one gentle nudge).
6. Apply tone rules: write like a peer, use contractions, and cut passive or salesy lines ("book a demo", "schedule a call with our team", "I'd love to show you", "let me know if you're interested", "when are you free?").

## Checks

- Offer matches the buyer's confirmed engagement level (no premature pitch).
- Every price, trial term, and proof point comes from user-confirmed facts.
- Reply stays under 80 words, answers the buyer's question first, and includes one clear closing mechanic with timezone/duration.
- Zero banned passive phrases ("when are you free?", "let me know if you're interested").
- Unconfirmed pricing or booking URLs are flagged for the user instead of invented.

## Output

```
Engagement level: <Curious | Interested | Ready | Urgent> — Evidence: "<buyer quote>"
Offer tier: <Entry | Proof | Primary>. Closing mechanic: <Calendar link | 2-3 slots | Exec preference | Self-serve>.

Draft reply (<N words>)
<plain text reply>

Items to confirm before sending
- <price / booking link / time slots / timezone>
```

## Approvals and stop conditions

- Never send replies, share calendar invites, or quote unconfirmed pricing or discounts without user approval.
- Stop if the buyer's reply is actually an objection or decline; route to Sales Objection Handling or suppress immediately on opt-out.

## Common failures

- Dodging a direct pricing question with "it depends, let's hop on a call".
- Sending a 200-word reply to a 10-word interested email.
- Asking "when works for you?" instead of proposing 2-3 specific times with a timezone.
- Saying "book a demo" when "grab 15 minutes" converts better.
- Chasing a quiet interested lead with four consecutive nudges.

## Source and adaptation

Handcrafted for dani-dex, drawing on the offer ladder, closing mechanics, and reply-to-meeting loop from Sellbird (`ethanplusai/sellbird`). Written from scratch in dani-dex house format; shares no upstream text and implies no partnership or endorsement.
