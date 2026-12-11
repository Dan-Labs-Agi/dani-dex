---
name: "Reddit Posts and Replies"
description: "Write a subreddit-specific post, useful comment, or founder feedback request. Check the current rules, disclose affiliation, and skip threads where there is no useful contribution."
---

# Reddit Posts and Replies

## Inputs

Get the exact community or thread, its current rules and pinned instructions, the user's relationship to anything they mention, and first-hand facts or an artifact they can share. Browse public pages if available or use pasted rules and thread excerpts. If rules or account eligibility cannot be checked, return a draft marked not ready or a no-post decision.

## Workflow

1. Read the thread and its top and recent replies. Identify the exact question and what is already answered. Skip stale or locked threads and any thread where the draft adds nothing. Do not turn every mention into an outreach opportunity.
2. Select the smallest useful format:
   - **Comment:** Answer the actual question first. Add a concrete step, constraint, or counterexample. Stop there if the reader can act on it.
   - **Text post:** Give the relevant context, what you tried, what happened, and what is still unknown. Ask one question members can answer from experience.
   - **Showcase or feedback thread:** Use the designated location and required flair. Describe the artifact and what feedback you need. Put a link only where explicitly permitted.
3. Match the title and flair to the actual content. Use the community's vocabulary without pretending to be a member or inventing experience. Disclose a material relationship before a permitted recommendation. Do not hide it with a personal account, a link in comments, or an unsolicited message. If the content is promotional and promotion is banned, skip it.
4. Plan the follow-up: answer factual questions, acknowledge corrections, and record repeated objections as evidence. If moderators remove the post, stop and note the reason; do not repost or switch accounts. Do not request votes or trade engagement.

## Example

Hypothetical showcase title: “My clip picker ranked the intro above the demo. How would you score a clip without sound?” In the body, disclose that you built it, show one permitted comparison, explain one candidate scoring rule, and ask readers what that rule misses. If the subreddit prohibits showcases, do not publish this as an unrelated advice post.

Hypothetical reply to “How do I stop reminders after someone pays?”: “Use payment status, not the reminder timer, as the last check. If payment webhooks are delayed, check the invoice again just before dispatch.” There is no need to name a tool.

## Output and review

Return the destination, rule check and date, title and flair if applicable, exact draft, disclosure, allowed link placement, and one follow-up cue. Mark it ready for human review, blocked, or no post. Keep proof and limitations close together. Judge a run by useful answers or feedback received, not karma. Draft only; do not post, vote, or message.
