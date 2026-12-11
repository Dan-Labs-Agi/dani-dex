---
name: "Multichannel Lead Follow-Up"
description: "Run one lead list across a professional network and email without contacting anyone twice: the order of touches, which channel carries the first message, one reply stopping both, and a suppression list that survives the campaign. Includes the counting rules that keep the result readable."
---

# Multichannel Lead Follow-Up

Two channels on one list only works if the list is one list. The person must not receive the same approach twice, and one reply must stop every channel. Decide that before the first message goes out.

## When to use

- The same people are reachable on a professional network and by email, and the user wants both used sensibly.
- An existing single-channel campaign has run out of room and the question is what to add next.
- Not for building the list, and not for writing the message. Use Buyer Signals and Evidence-Backed Messaging for those.

## Inputs

1. **The list.** One row per person: name, company, role, the network profile, the email address if the user already holds it, the source of each, and the date it was checked.
2. **The messages.** One first message per channel, already drafted and approved.
3. **The order.** Which channel goes first, and why: where the person actually reads, and where a reply is likely.
4. **Limits.** Weekly connection requests, daily email volume, working hours, and the user's own follow-up capacity.

## Steps

1. Deduplicate the list on the person, not the row: same person at two companies is one person, and the current company wins if it is dated.
2. Mark the source and the date for every contact field. An address the user did not supply, or one older than the campaign, is unverified and does not go in the first send.
3. Choose the order and write it down. Default: the professional network carries the first touch when the person is active there, and email carries the follow-up; reverse it when the user has a real relationship by email.
4. Write the touch plan: what goes on which day, what the second touch adds, and how many touches before the person is left alone. Two touches is usually enough; a third needs a reason.
5. Define the stop rules before sending: any reply, any unsubscribe, any bounce, any "not now", and any opt-out on either channel stops both channels for that person.
6. Keep one suppression list for the campaign, checked before every send, and record the reason and the date for each entry.
7. Set the counting rules: what counts as a qualified reply, what counts as a negative reply, how duplicates and late replies are handled, and which channel gets credit when both were used.
8. Hand over the plan and the first batch. Send nothing until the user approves, and send from the user's own accounts only.

## Checks

- No person receives the same content twice, and no person is contacted on the second channel after replying on the first.
- Every address is either supplied by the user or verified in this campaign, with the date.
- Volume stays inside the network's weekly limits and the user's own capacity.
- Each message stands alone; the email does not assume the person saw the connection request.
- No tracking that the person did not agree to, and no third-party enrichment.
- Negative replies are counted separately from silence.

## Output

```
List: <n people after deduplication>. Suppressed: <n> (<reason>).

Touch plan
| Day | Channel | What it says | Stop rule |

First batch: <n people, channel, date>
Suppression list: <who, why, when>
Counting rules: qualified reply = <definition>; negative reply = <definition>; credit goes to <rule>.
```

## Approvals and stop conditions

- The user sends. This skill prepares the plan, the batches and the drafts.
- Never contact someone who has opted out on either channel, and never re-add a suppressed person without the user saying so in that conversation.
- Stop if the user asks to email an address that was guessed, bought or scraped.
- Stop if the plan would exceed a platform limit or the user's stated volume.

## Common failures

- Two campaigns running at once with no shared suppression list.
- An email that says "as I messaged you on the network" when the request was never accepted.
- Counting a reply on one channel and continuing the other.
- Sending the same text on both channels a day apart.
- Reporting a combined reply rate with no per-channel denominator.

## Source and adaptation

Written for dani-dex from the public description of PumpGTM's same-lead-list play at pumpgtm.com/skills/linkedin-email-same-list, read 11 December 2026. Their version runs their paid product through their own tools; this is our own version of the idea, shares no text with it, and implies no partnership or endorsement.
