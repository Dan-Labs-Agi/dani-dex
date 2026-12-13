---
name: "Investor Narrative Memo"
description: "Write a 2-to-4-page investor narrative memo (YC and Sequoia style) that partners can read in five minutes and forward internally. Anchors the story on a 3-to-4-point fundraising vertebrae, separates verified facts from assumptions, includes explicit risks, and outputs a forwardable one-paragraph blurb."
---

# Investor Narrative Memo

Top pre-seed, seed, and Series A investors increasingly prefer a sharp written memo over a cryptic slide deck because a memo exposes how clearly the founder thinks and can be forwarded straight to a partnership meeting. This skill turns verified company facts into a tight, scannable investment memo.

## When to use

- Preparing a pre-read or post-meeting narrative memo for seed or Series A investors.
- Sharpening the core fundraising thesis ("fundraising vertebrae") before building slides or pitching.
- Replacing a bloated 30-page business plan with a 2-to-4-page partner-ready document.
- Not for generating 16:9 HTML slides (use `seed-deck`) or a 9-section traditional business plan (use `seed-plan`).

## Inputs

1. **Company facts pack.** What the product does in plain words, who buys it, pricing, traction numbers (revenue, growth, retention, usage, pipeline), team backgrounds, prior funding, and the exact ask. Read from workspace files if available; else ask the user to paste.
2. **Stage and target investor.** Pre-seed, seed, or Series A, and whether the memo is a pre-meeting teaser or a post-first-call deep dive.
3. **Evidence sources.** Customer quotes, cohort data, product screenshots or metrics exports, and market sizing sources. Anything unverified is marked `[FOUNDER TO CONFIRM]`.

## Steps

1. **Build the fundraising vertebrae first.** Write 3 to 4 single-sentence pillars that, if an investor believes even one or two of them, make the investor afraid to miss the company (for example: undeniable pull/retention, a structural "why now" shift, a wedge into a massive category, or founder-market fit that cannot be copied). Get the vertebrae sharp before drafting prose.
2. **Draft the eight-section memo (target 1,000 to 1,800 words, 2 to 4 pages):**
   - **1. TL;DR & The Ask (max 100 words):** One-sentence company definition, 3 headline metrics with dates, exact round size/instrument, and what the capital unlocks.
   - **2. The Problem & Why Now:** Who has the pain today, what clunky workaround they pay for, why existing incumbents fail structurally, and the specific technical, regulatory, or market shift that makes this possible now.
   - **3. Product & Wedge:** How the product works in concrete terms, why users switch in days rather than quarters, and how the initial wedge expands into a larger platform.
   - **4. Traction & Proof of Pull:** Chronological metrics table (MRR/ARR, MoM growth, active accounts, retention/NRR, payback or conversion) with exact dates and denominators. Include 1 to 2 specific customer proof points (anonymized if needed).
   - **5. Market Opportunity (Bottom-Up):** Bottom-up math (`targetable customers x annual contract value`) rather than a vague top-down percentage of a trillion-dollar market. Cite every external number.
   - **6. Go-To-Market & Distribution:** How you acquire customers today, what channel already works, sales cycle and ACV, and what scales next.
   - **7. Competition & Defensibility:** Honest 2x2 or table of real alternatives (including spreadsheets or doing nothing), where competitors are strong, and your compounding advantage (data, workflow lock-in, distribution, speed).
   - **8. Team, Risks & Use of Funds:** Why this team wins this specific market; 2 to 3 real risks stated plainly with how you are mitigating them; exact allocation of the raise tied to 18-to-24-month milestones.
3. **Write the forwardable blurb.** Distill the memo into one 60-to-90-word paragraph a founder or partner can paste into an email without editing.
4. **Run the claim-to-evidence audit.** List every number, customer name, and market claim in the memo with its source or mark it `[FOUNDER TO CONFIRM]`.

## Checks

- Every metric has a date, a denominator, and a clear definition (never mix GMV with net revenue, or bookings with recognized ARR).
- Zero buzzword filler ("revolutionary", "disruptive", "AI-powered paradigm shift", "conservative 1% of a $100B market").
- Risks section names genuine execution or market risks rather than disguised humblebrags.
- Memo fits comfortably in 1,000 to 1,800 words; every section starts with its conclusion in bold or one crisp topic sentence.
- No invented customer names, quotes, or traction figures.

## Output

```
# <Company Name> — Investor Memo (<Month Year>)

## Fundraising Vertebrae (Internal — keep or cut before sending)
1. <pillar 1>
2. <pillar 2>
3. <pillar 3>

## Forwardable Blurb (60-90 words)
<self-contained paragraph>

---

## 1. TL;DR & The Ask
...
## 2. Problem & Why Now
...
## 3. Product & Wedge
...
## 4. Traction & Proof of Pull
| Metric | Value | Period / As Of | Notes |
| --- | --- | --- | --- |
...
## 5. Market Opportunity (Bottom-Up)
...
## 6. Go-To-Market & Distribution
...
## 7. Competition & Defensibility
...
## 8. Team, Risks & Use of Funds
...

---

## Claims to Confirm Before Sharing
- "<claim>": <source or MISSING — confirm before sending>
```

## Approvals and stop conditions

- Never send, upload, or share the memo outside the workspace.
- Do not publish confidential customer names or unredacted revenue figures without marking them for founder approval.
- Stop if the user provides no product description and no facts; ask up to 5 focused questions to gather the minimum facts first.

## Common failures

- Top-down "1% of a $500B market" sizing instead of bottom-up customer math.
- Hiding weak metrics or blending GMV/bookings into ARR, which destroys trust in diligence.
- Writing a 10-page essay that no partner finishes reading.
- Claiming "we have no competitors" instead of explaining why buyers stick with their current workaround.
- Leaving out the "Why Now" catalyst or the exact milestones the raise buys.

## Sources and craft

Synthesised from Y Combinator's Series A Guide and Investment Memo framework (ycombinator.com/library), Sequoia's Business Plan structure (sequoiacap.com), DocSend pitch reading-time benchmarks (docsend.com), and First Round Review founder memo playbooks (review.firstround.com). Original instructions written for dani-dex.
