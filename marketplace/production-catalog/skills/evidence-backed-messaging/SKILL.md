---
name: "Evidence-Backed Messaging"
description: "Write a post, page, first message, demo script or investor update that claims only what can be proved. Builds a brief first, writes through situation, obstacle, mechanism, proof and next step, and returns a claim register naming every number and capability that still needs checking."
---

# Evidence-Backed Messaging

Most weak copy fails on the same point: it promises an outcome nobody can back up. Settle the brief and the proof before writing a sentence, then hand back the draft plus the claims that are still unverified.

## When to use

- A post, page section, cold message, investor or client email, or a script for a recorded demo.
- Any copy where a wrong number or an invented capability would embarrass the user.
- Not for bulk sequences or list building. This skill writes one artifact at a time.

## Inputs

1. **The brief.** Speaker, reader, the reader's question, the one takeaway, the proof available, the next action, and the format limits.
2. **Approved facts.** Product documentation, pricing, current capability, known limitations. Anything not in this set is unproved, however plausible.
3. **Customer evidence.** Case notes, measured results, quotes the customer allowed. Distinguish "we measured it" from "a customer said it" from "we expect it".
4. **Voice.** Two or three things the user has actually published, or an explicit instruction about tone.

## Steps

1. Fill the working brief before drafting. If the speaker or the reader is unclear, ask once with `ask_user`; a founder's post and a company page are different artifacts.
2. Check every fact you intend to use against the approved set. Move anything unsupported into the claim register as unproved rather than writing around it.
3. Draft through five elements, using only the ones the format needs: situation the reader recognises, obstacle that makes it costly, mechanism that could help, proof that can be shown, next step proportionate to the reader's readiness.
4. Keep three levels of claim apart: category (what this kind of product is for), capability (what this version does, checkable in documentation), and outcome (what changed for someone, needs measurement and permission).
5. For a first message, connect one verified observation to a tentative job hypothesis and one easy-to-answer question. No fake familiarity, no invented prior contact, no "I loved your post".
6. For a demo or video script, map each spoken claim to the visible action that supports it, and keep illustrative data visibly labelled as illustration.
7. For an investor or client update, lead with the decision or the number, keep each metric with its period and its comparison, and name the misses in the same voice as the wins.
8. Build the claim register while drafting: the statement, its support, whether it is publishable now, and what would make it publishable.
9. Revise for claims first, then for shape: does the opening name a real situation, does the middle explain a mechanism, does the close ask for something the reader can do.
10. Return the finished artifact, then the claim register and the assumptions behind it.

## Checks

- Every number has a source, a period and a denominator. No number appears because it sounds strong.
- Demo data is labelled as demo data. A forecast is labelled a forecast. Impressions are never called pipeline, and replies are never called meetings.
- No invented scarcity, endorsements, comparative superiority, contractual promises, customer names or logos.
- No claim that a competitor is worse unless a dated, inspectable comparison supports it.
- The next step is one action, sized to the reader.
- Nothing is posted, scheduled or sent by this skill.

## Output

```
<the artifact>

Claim register
| Claim | Support | Publishable now | What would make it publishable |

Assumptions to confirm
- <speaker, audience, fact or voice assumption and why it matters>
```

## Approvals and stop conditions

- Drafting is not publishing. Never post, schedule, email or message. Show the words and let the user send them.
- Never name a customer, quote a person or use a logo without the user's confirmation that permission exists.
- If the user asks for a claim the approved facts cannot support, say which claim fails and offer the strongest supportable version.
- Stop if the requested artifact would misrepresent a measured result, a price, or a capability that does not exist yet.

## Common failures

- A clean draft with a number nobody can source.
- Borrowing a competitor's sentence pattern and swapping the brand.
- Explaining the product before naming the reader's situation.
- Three requests in one message.
- Polishing the prose while the central claim stays unproved.

## Source and adaptation

Adapted for dani-dex from PumpGTM's free GTM skill library at pumpgtm.com/skills, from the brand context and messaging skill in their downloadable pack, read 11 December 2026. The method is theirs; this text is rewritten for our tools and our house format, and no part of it is a partnership or endorsement.
