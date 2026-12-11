---
name: "GTM Test Plan"
description: "Turn a disputed growth idea into a bounded test with a decision rule: what changes, who is eligible, how the outcome is counted, what each result would mean, and when to stop. Refuses to invent a baseline, a sample size or a result, and keeps an unrun test in the future tense."
---

# GTM Test Plan

A test earns its cost when the team has agreed, before it runs, what result would change their mind. Write that agreement first, then the smallest design that can produce it.

## When to use

- Someone wants to change targeting, a message, an offer, a channel or a follow-up cadence and the evidence is a hunch.
- Two people disagree about whether something worked.
- Before spending more on an approach that has only anecdotal support.
- Not for a decision one conversation or one page can settle.

## Inputs

1. **The assumption.** What the team believes, and what would fail if it were false.
2. **The current approach.** What happens today, with counts and dates if they exist.
3. **The proposed change.** Exactly what differs, and whether it is one element or a package.
4. **Eligible volume.** How many accounts or people per week could enter, and any eligibility rules.
5. **Limits.** Time, money, people, and the conditions that would make the team stop early.
6. **The decision owner.** Who reads the result and what they will do with each outcome.

## Steps

1. If several ideas are on the table, build an assumption map first: assumption, what fails if it is false, existing evidence, the cheapest observation that would discriminate, and why it comes first. Prefer assumptions that are weakly supported and capable of invalidating the whole plan.
2. Check prerequisites. Message testing is premature when the audience cannot use the offer at all; settle the audience question first.
3. Name the uncertainty precisely: does the account have the problem, does the signal identify likely buyers, does the opener earn a useful reply, does the offer warrant commitment, or does the workflow actually remove friction.
4. Choose the method that addresses that uncertainty, and say what it cannot establish: interviews explain a problem but never measure a conversion lift; an account audit tests a selection signal but not demand; a prototype proves a task can run but not that anyone will adopt it.
5. Write the test card: decision, prediction with its reason, eligibility and exclusions, comparison (or an explicit discovery-only study), primary outcome with its denominator and window, operating limits, and the interpretation rule for adopt, reject and investigate further.
6. Define the primary metric fully: the event, the eligible unit, the denominator, the counting period, the deduplication rule and the source. Keep accounts with a shared buying decision together rather than counting each contact separately.
7. Decide how results will be reported before they exist: absolute change in percentage points, relative change against the control, and the practical value at the team's real volume. Say which uncertainty method will be used, or say that none is available.
8. Match the claim to the volume. Ask for the baseline, the smallest worthwhile difference, the eligible volume and the follow-up lag. If the inputs or a calculation are missing, leave the required sample unresolved instead of asserting one. When volume is too low, design a learning study and state its limits.
9. Run it only on the user's instruction, then check execution before reading outcomes: assignment recorded, exposures complete, duplicates handled, concurrent changes noted, and every group given its full window.
10. Close with one of four conclusions: supported for the tested conditions, not supported at the tested effect, inconclusive, or invalidated by execution problems. Keep "inconclusive" distinct from "no difference", and keep a next experiment distinct from a recommendation to roll out.

## Checks

- A decision rule exists before the test runs, and it names what each outcome means.
- A qualified reply is defined before counting: automated replies, duplicates and unsubscribes are not qualified.
- Negative responses are counted, so a higher reply rate cannot hide a worse experience.
- A package test supports a conclusion about the package only, never about one element inside it.
- No invented baseline, no invented sample size, no confidence label without a method.
- An unrun plan stays in the future tense and its results table stays empty.

## Output

```
Decision this unlocks: <action>. Owner: <who>. Date: <date>.

Assumption: <statement>. It fails if <observation>.

Test card
| Field | Value |
| Prediction | <audience, change, expected behaviour, reason> |
| Eligibility | <inclusion, exclusion, unit compared> |
| Comparison | <control vs variant, or discovery-only> |
| Primary outcome | <event, denominator, window, counting rule> |
| Limits | <time, spend, exposure, stop conditions> |
| Interpretation | adopt if <x>; reject if <y>; investigate if <z> |

Volume check: baseline <n>, smallest worthwhile difference <n>, eligible volume <n>, sample requirement <calculated or unresolved because <reason>>.

Results (fill only after the run): <group, eligible, exposures, qualified outcomes, adverse outcomes, deviations>
Conclusion: <supported | not supported | inconclusive | invalidated> and what remains untested.
```

## Approvals and stop conditions

- Planning does not launch anything. No campaigns, no messages, no spend, no account changes without the user's explicit instruction.
- Stop if the team wants a conclusion the volume cannot support, and offer the learning study instead.
- Stop if the proposed change would contact people who did not consent, or would breach a platform's limits.
- Report an interrupted or contaminated test as inconclusive rather than salvaging the numbers.

## Common failures

- A test with no decision attached, run because testing feels rigorous.
- Changing three things and claiming credit for one.
- Comparing two lists with different senders or channels and calling it a message test.
- A result read at the first encouraging week.
- Statistical language used to dress up two percentages that differ.

## Source and adaptation

Adapted for dani-dex from PumpGTM's free GTM skill library at pumpgtm.com/skills, from the test designer skill in their downloadable pack, read 11 December 2026. The method is theirs; this text is rewritten for our tools and our house format, and no part of it is a partnership or endorsement.
