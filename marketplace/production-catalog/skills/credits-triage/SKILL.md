---
name: "Credits Triage"
description: "Find startup credit and grant programs that fit what the product needs, then qualify each one before any application is written. Checks eligibility gates, the real tier on offer, cost of entry, binding terms, and expiry. Ranks programs and says which to skip. It never applies and never pays."
---

# Credits Triage

## When to use

- Looking for cloud, GPU, LLM inference, tooling credits or cash grants for a small team.
- Before writing any application. Triage first, because every program costs hours in forms and follow-up.
- Not for writing the application. Use Credits Application after this.

## Inputs

1. **The filter.** What the product needs, for example "GPU or LLM inference only". Ask once. If the user gives none,
   propose one from their product and wait for a yes.
2. **Team facts.** Country, company age, funding stage, whether a company is incorporated, and any accelerator or
   perk platform they already belong to. Use only what the user says.
3. **Programs already tried.** The ledger, if there is one. Skip those.

## Where to look

- The startup page of each cloud provider.
- Perk catalogs of any accelerator or VC platform the team belongs to, even a free tier. One catalog lists many vendors.
- Model and inference provider pricing or docs pages that mention a startup tier.
- Founder communities and deal lists.
- If no public program exists, a short founder email to the provider's startups or partnerships team. Smaller GPU and
  inference providers answer these more often than expected.

Rank the categories by value: cash grants, GPU compute credits, LLM inference credits, then tooling credits.
Tooling credits are secondary.

## Steps

1. Apply the filter. Drop anything outside it and say why in one line.
2. For each program that stays, check in this order and record the source page for each answer:
   1. Eligibility gates: geography, company age, funding stage, incorporation, "no prior credits from us".
      One disqualifier ends it. Read the FAQ before anything else.
   2. What is offered. "Up to X" is a ceiling, not an offer. Find the tier the team would get. Separate credits
      that can be used from "plan value".
   3. Cost of entry: card required, entry fee, paid account first. Any cost needs a decision from whoever owns the card.
   4. Binding terms: publicity or logo rights, exclusivity, clauses on training models with outputs, auto-renewal
      into a paid plan, revocation rights. Flag anything unusual.
   5. Expiry and caps. A short expiry with a monthly cap is worth far less than the headline.
3. Mark each program: apply, ask first, or skip.
4. Rank the apply list by fit with the filter, then by speed to a usable balance.

## Checks

- Every eligibility answer has a source page. No source means "unknown", never "eligible".
- No amount is given as a fact unless a page states it for the tier the team would get.
- A program with a cost of entry is "ask first".
- A program with a term that is unusual is "ask first", and the term is quoted.

## Output

A table: program, category, eligibility (pass, fail, unknown), real offer, cost of entry, terms to flag, expiry,
decision. Then the ranked apply list, then the skipped list with one reason each.

## Approvals and stop conditions

- Never apply, sign up, enter a card, or accept terms. Triage reads pages only.
- Stop and ask when a program needs money or a card.
- Do not guess an eligibility answer. Mark it unknown and say what would settle it.

## Common failures

- Chasing every program instead of filtering by what the product needs.
- Treating "up to X" as the offer.
- Missing a disqualifier that sits in the FAQ.
- Missing that a "compute" credit excludes GPUs. Ask the provider in writing which GPU types the credit covers.
