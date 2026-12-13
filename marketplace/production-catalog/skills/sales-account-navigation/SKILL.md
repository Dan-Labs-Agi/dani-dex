---
name: "Sales Account Navigation"
description: "Coordinate multi-contact prospecting and enterprise multi-threading inside one account: choose the right entry level by deal size, map the 6 buying-committee roles, enforce 5-business-day spacing between contacts, share context across threads, and stop cleanly after 3 non-responses or any opt-out."
---

# Sales Account Navigation

A company is one account, not a pile of unrelated contacts. Contacting three people at the same company on the same day looks like spam; single-threading a complex deal leaves you one reorganization away from a loss.

## When to use

- Deciding who to contact first at a target account based on deal size.
- Expanding from one contact to a second or third stakeholder (multi-threading up, down, or sideways).
- Coordinating account-level spacing, context handoffs, and stop rules when multiple contacts exist.
- Not for drafting the actual email copy; pair with Sales Cold Email Sequence or Outreach Draft.

## Inputs

1. **Account profile.** Company name, size, industry, and estimated annual/monthly deal value.
2. **Known contacts.** Public roles or named contacts, seniority, department, and any prior touchpoints or replies.
3. **Deal stage.** Cold outbound, active discovery, or pre-proposal enterprise evaluation.

## Steps

1. Classify each contact's seniority from their current title:
   - **C-Suite / Founder:** CEO, CTO, CFO, CMO, COO, CRO, Chief X, Founder.
   - **VP / Head:** EVP, SVP, VP, Head of X.
   - **Director:** Senior Director, Director of X.
   - **Manager / Lead:** Senior Manager, Manager, Team Lead.
   - **Individual:** Engineer, Analyst, Specialist, Coordinator.
2. Pick the **first entry point** using the deal-size matrix:
   - **Small purchase (<$500/mo):** Start with End User or Manager -> second contact: their Manager/Director -> avoid C-suite first (too senior).
   - **Mid-market ($500 to $5k/mo):** Start with Director or VP -> second contact: Manager who runs the workflow -> avoid junior ICs first.
   - **Enterprise ($5k+/mo):** Start with VP or C-suite (problem owner) + build a Manager/Director champion -> avoid junior staff first.
3. For mid-market and enterprise deals, map the **6 buying-committee roles** and mark each `Confirmed`, `Inferred`, or `Unknown`:
   - Economic Buyer (budget sign-off)
   - Champion (internal advocate with power)
   - Technical Evaluator (IT, security, integration)
   - End User Representative (daily operator)
   - Procurement / Legal Gatekeeper (contract & vendor risk)
   - Skeptic / Blocker (incumbent owner or status-quo defender)
4. Apply **outbound account-pacing rules**:
   - Start with **one** contact at a time. Never email multiple people at the same company on the same day.
   - Wait at least **5 business days** after Contact A before approaching Contact B.
   - Move based on signal: no reply from Manager -> step up to VP; VP says "talk to my team" -> contact Manager and reference the VP's redirect; Manager is engaged -> ask to loop in their boss with a forwardable summary.
5. Share verified context across contacts inside the account log so Contact B never gets a pitch that ignores Contact A's reply.
6. Enforce **account-level stop rules**: stop all outreach to the company if (a) 3 distinct contacts have been reached with zero response, (b) any contact says "not interested" or opts out, or (c) new facts disqualify the company.

## Checks

- No two contacts at the same account are emailed simultaneously.
- At least 5 business days separate sequential cold approaches within one company.
- Every buying-committee role distinguishes confirmed facts from inferences.
- Cross-contact references quote only real, verified replies (never fake referrals).
- Account-level stop rules override any individual contact sequence.

## Output

```
Account: <company>. Deal tier: <Small | Mid-market | Enterprise>. Stage: <stage>.

Buying committee map
| Role | Name / Title | Seniority | Status (Confirmed / Inferred / Unknown) | Last touch |

Entry & threading sequence
1. Primary contact: <name/role> — <why this level first>
2. Next thread (after >=5 business days or reply trigger): <name/role> — <condition & context to carry>
3. Stop condition: <3 non-responses | any opt-out | disqualifier>
```

## Approvals and stop conditions

- Plans account navigation and threading only; never sends messages or adds contacts to sequences.
- Stop all account outreach immediately if any contact opts out or asks not to be contacted.
- Never claim a colleague "referred" you unless that person explicitly said to contact them.

## Common failures

- Carpet-bombing five people at the same company on Monday morning so they compare screenshots in Slack.
- Pitching a $200/mo self-serve tool to a Fortune 500 CEO, or pitching a $50k/yr platform to a junior analyst.
- Staying single-threaded with one friendly manager all the way to proposal, then losing to an unseen VP or infosec blocker.
- Forgetting to stop Contact B's scheduled sequence after Contact A replied "not interested".

## Source and adaptation

Handcrafted for dani-dex, drawing on account navigation rules from Sellbird (`ethanplusai/sellbird`) and enterprise buying-committee mapping practices. Written from scratch in dani-dex house format; shares no upstream text and implies no partnership or endorsement.
