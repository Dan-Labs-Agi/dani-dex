---
name: "Diligence and References"
description: "Manage investor due diligence and customer or founder reference checks without sinking the round: gate disclosures across three stages, clarify what a VC is testing before sharing raw lists, prep and pace customer references, track diligence Q&A, and run backchannel reverse references on lead investors."
---

# Diligence and References

Unstructured diligence kills live rounds: dumping raw customer lists gets your best customers spammed by ten funds, inconsistent numbers erode trust overnight, and skipping reverse references locks you onto a board with a difficult partner for a decade. This skill turns diligence into a controlled, two-way process.

## When to use

- An investor asks for diligence materials, customer calls, or deep financial/product data during a raise.
- Organizing a diligence Q&A tracker across multiple funds so every investor gets fast, consistent answers.
- Preparing and pacing customer references so they are brief, informed, and never overwhelmed.
- Running backchannel reverse-reference checks on a prospective lead investor before signing a term sheet.
- Not for creating the 9-folder data room directory index itself (use `seed-dataroom`).

## Inputs

1. **Investor request & stage.** Which fund is asking, what exact items they asked for, and where they are in the funnel (pre-first-call, post-first-call / pre-partner, or post-term-sheet confirmatory diligence).
2. **Company materials.** Current metrics, cohort summary, data room index, and list of 3 to 5 willing reference customers (with relationship owner and last time they took an investor call).
3. **Lead investor candidates (for reverse diligence).** Partner name, fund name, and 3 to 5 founders from their portfolio (ideally both breakout winners and companies that struggled or pivoted).

## Steps

1. **Apply the three-tier disclosure gate before sharing anything:**
   - **Tier 1 (Pre-first-call / Teaser):** Short deck or narrative memo, headline metrics, product demo clip. Never share raw customer lists, detailed cap table, full contracts, or bank statements here.
   - **Tier 2 (Post-first-call / Partner pitch):** Cohort retention summary, anonymized customer revenue breakdown (Customer A, B, C), financial model, product roadmap, and 1 to 2 curated customer references only once a partner is genuinely leaning in.
   - **Tier 3 (Post-term-sheet / Confirmatory):** Incorporation docs, full cap table, IP assignments, signed customer contracts, raw customer references, and background checks.
2. **Clarify the underlying question before dumping raw data.** When an investor asks for something sensitive (for example, "send me your full customer list" or "send raw database exports"), draft a crisp 2-sentence reply asking what specific question they are trying to test, and offer an anonymized summary or targeted call that answers it cleanly without exposing sensitive data.
3. **Run the diligence Q&A tracker.** Log every question across all funds in one canonical ledger (`Question`, `Fund`, `Date Asked`, `Canonical Answer`, `Supporting File`, `Status`). Answer within 24 hours, and ensure numbers match the deck, memo, and model to the decimal.
4. **Prep and pace customer references:**
   - Rotate across 3 to 5 vetted customers so no single customer gets hit by multiple funds in one week.
   - Only introduce a customer to an investor who is near a partner vote or term sheet — never during early casual exploration.
   - Send the customer a 4-line prep note beforehand: who is calling, how long (15 minutes max), the 2 topics they will likely ask about (why you bought, how you use it), and an easy opt-out.
   - Never ask a customer to exaggerate; authentic, specific feedback converts far better than coached praise.
5. **Run reverse-reference checks on every prospective lead investor before signing.** Identify 4 to 6 founders the partner backed (at least 2 who did **not** have a smooth rocket-ship ride — that is where a partner's real character shows). Draft a short outreach note and a 6-question 15-minute call script:
   - How did they behave when you missed a quarter or had to pivot?
   - Are they responsive when you need help, and do they stay out of your way when you do not?
   - Did they deliver on the specific hiring, customer, or follow-on intros they promised during the pitch?
   - How do they act in board meetings — prepared and constructive, or reactive?
   - Did they support follow-on rounds, or create signaling issues?
   - If you started a new company tomorrow, would you take their money again? (Listen for hesitation.)

## Checks

- Every requested document is mapped to Tier 1, Tier 2, or Tier 3 before recommending disclosure.
- Never include passwords, API keys, personal ID numbers, or unredacted customer PII in any diligence response.
- Every customer reference intro has explicit customer opt-in and load-balancing across references.
- Reverse-reference list deliberately includes non-consensus or struggling portfolio founders, not just the partner's hand-picked references.
- All numbers in the Q&A ledger are checked for consistency against the deck and financial model.

## Output

```
# Diligence & Reference Plan (<Date>)

## 1. Disclosure Gate Check
| Requested Item | Asking Fund | Current Stage | Gate Tier | Action (Share / Anonymize / Hold for Term Sheet) |
| --- | --- | --- | --- | --- |

## 2. Clarifying Reply (for Overscoped or Early Requests)
<2-3 sentence polite, crisp draft>

## 3. Canonical Diligence Q&A Ledger
| ID | Question | Fund | Canonical Answer | Proof Source | Status |
| --- | --- | --- | --- | --- | --- |

## 4. Customer Reference Roster & Prep Note
| Customer | Contact | Calls This Month | Status |
| --- | --- | --- | --- |

Prep note draft (<4 lines>):
<draft>

## 5. Investor Reverse-Reference Plan (<Partner>, <Fund>)
- Target founders to reach (include both winners and tough-period companies): <list or criteria>
- Outreach note (<= 60 words): <draft>
- 6-question call script: <list>
```

## Approvals and stop conditions

- Never email investors or customers, share files, or grant data-room permissions automatically.
- Flag any confidentiality or NDA restriction in customer contracts before naming a customer to an investor.
- Stop and flag immediately if a number in the diligence answer contradicts the pitch deck or financial model so the founder reconciles it before sending.

## Common failures

- Handing a raw list of 30 customers to a VC who cold-calls the wrong contact on a bad day.
- Burning out your two happiest customers by routing 10 early-stage VCs to them.
- Sharing full legal contracts or cap tables before a partner has real conviction.
- Calling only the two portfolio founders the VC hand-picked for you during reverse diligence.
- Sending slightly different ARR or churn definitions to two different partners at the same firm.

## Sources and craft

Synthesised from Y Combinator's Series A Guide (Aaron Harris on diligence and reference traps, ycombinator.com/library), First Round Review investor backchannel guides (review.firstround.com), and IR Kit diligence checklists (github.com/howieyoung/ir-kit). Original instructions written for dani-dex.
