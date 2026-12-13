---
name: "Warm Intro Mapping"
description: "Map the highest-signal warm introduction paths to target investors, filter out funds with competing portfolio companies, rank introducers by credibility, and draft double opt-in forwardable intro emails. Never fabricates relationships or sends outreach."
---

# Warm Intro Mapping

A warm introduction from a founder an investor already backed converts at many times the rate of cold email, while a weak or conflicted intro burns social capital. This skill turns a target investor list and the founder's real network into a conflict-checked intro plan and ready-to-forward double opt-in emails.

## When to use

- You have a target list of VC partners or angels (for example from `seed-investors`) and want to map warm paths before launching outreach.
- Checking target funds for competing portfolio companies before sharing a deck or memo.
- Writing concise, double opt-in forwardable intro requests that take an introducer under 30 seconds to forward.
- Not for cold investor emails (use `investor-cold-outreach`) or researching investors from scratch (use `seed-investors`).

## Inputs

1. **Target investors.** Partner name, fund name, stage focus, and why they fit. Read from workspace files (`seed/investors.json`, CSV, or notes) or user paste.
2. **Founder's real network.** Existing angels, advisors, former colleagues, customers, lawyers, accelerator alumni, or founders the user genuinely knows. Never invent or guess relationships.
3. **Company facts & hook.** One-line product description, 1 to 2 verified traction proof points, round size, and optional teaser link.
4. **Competitor list.** Direct competitors and close substitutes so portfolio conflicts can be caught early.

## Steps

1. **Run the portfolio conflict screen first.** For each target fund, inspect their public portfolio page (via browser or user-supplied data) against the user's competitor list. Flag each fund as:
   - **Clear:** No direct competitor found (record date checked and source page).
   - **Adjacent — verify:** Portfolio company in an adjacent category; note the overlap so the founder can decide.
   - **Conflicted — remove:** Active direct competitor in portfolio. Recommend removing the fund from the list to avoid wasted meetings and competitive information leakage.
2. **Rank introducer paths by signal quality.** For each cleared target partner, map every verified path from the founder's network and rank using the five-tier signal ladder:
   - **Tier 1 (Highest):** Founder of a current portfolio company backed by that exact partner (especially a winning or respected company).
   - **Tier 2:** Co-investing angel or seed VC who has done deals with that partner.
   - **Tier 3:** Another VC who genuinely respects the founder (even if they passed for stage/mandate reasons).
   - **Tier 4:** Respected operator, executive, or customer in the partner's domain.
   - **Tier 5 (Lowest):** Startup lawyers, accountants, or general acquaintances (useful only when higher tiers do not exist).
3. **Pick one primary path and one backup per partner.** Never ask two introducers to introduce you to the same partner at the same time — it signals disorganization.
4. **Apply the double opt-in forwardable email structure.** For each chosen path, draft two cleanly separated blocks:
   - **Top note to the introducer (2 to 3 sentences):** Name the exact partner and fund, state why you are asking this specific introducer, make it effortless to say no ("totally fine if you do not know them well"), and point to the blurb below.
   - **Forwardable blurb (70 to 120 words, self-contained):** Written in third person or clean first person so the introducer can forward without editing:
     - Subject line: `Intro: <Company> (<1-line category/traction>) <> <Partner Name>`
     - 1 sentence: what the company does in plain language.
     - 1 to 2 sentences: concrete verified traction/team proof points.
     - 1 sentence: why this specific partner/fund (naming a real thesis or relevant non-competing portfolio investment).
     - 1 clear ask: a 20-minute intro call, plus optional deck/memo link only if the founder chooses to include it.
5. **Track introducer bandwidth.** Never ask one person for more than 3 to 5 intros at once; batch requests so your best referrers do not burn out.

## Checks

- Every introducer relationship comes strictly from the founder's supplied network; never fabricate mutual contacts.
- Every target fund has a conflict-screen status (`Clear`, `Adjacent`, or `Conflicted`) with a source and date checked.
- No two introducers are assigned to the same partner simultaneously.
- Every forwardable blurb is under 120 words, names the specific partner (never just the fund), and contains zero unverified metrics.
- Every intro request gives the introducer an explicit, low-friction opt-out.

## Output

```
Portfolio Conflict Screen
| Fund | Partner | Status | Potential Overlap | Source & Date |
| --- | --- | --- | --- | --- |

Warm Intro Map
| Priority | Partner & Fund | Primary Introducer (Tier) | Backup Introducer | Status |
| --- | --- | --- | --- | --- |

---

### Intro Draft: <Partner Name> (<Fund>) via <Introducer Name>

**Note to <Introducer Name>:**
<2-3 sentences with easy opt-out>

**Forwardable Blurb:**
Subject: <subject line>
<70-120 word self-contained blurb>

Claims to confirm before sending
- <claim or relationship to verify>
```

## Approvals and stop conditions

- Never send emails, LinkedIn messages, or DMs. Draft only; the founder sends every intro request.
- Never claim a warm relationship or shared history that the founder did not explicitly confirm.
- Stop if the founder has not supplied their network list; ask for their top 10 to 20 trusted contacts or offer to switch to `investor-cold-outreach` for cold targets.

## Common failures

- Asking an introducer to "intro me to Sequoia" without naming the exact partner or writing a forwardable blurb.
- Pitching a VC who already backed a direct competitor and leaking roadmap or metrics.
- Asking three different people to intro you to the same partner in the same week.
- Writing a 400-word forwardable email that the introducer has to rewrite before forwarding.
- Treating a cold LinkedIn 2nd-degree connection as a real warm intro.

## Sources and craft

Synthesised from NFX Fundraising Manual (nfx.com), Y Combinator Seed and Series A Guides (ycombinator.com/library), First Round Review warm-intro playbooks (review.firstround.com), and Startup Project fundraising guides (startupproject.org). Original instructions written for dani-dex.
