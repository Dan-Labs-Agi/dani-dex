---
name: "LinkedIn Conversation Drafts"
description: "Draft a professional public comment, connection note, or one-to-one LinkedIn message using relevant, verifiable context. Keep send decisions manual and stop when there is no good reason to contact someone."
---

# LinkedIn Conversation Drafts

## Inputs

Get the user's purpose, existing relationship, a post or professional signal that the person made public, and what useful information the user can offer. Use supplied excerpts or permitted public access. Do not scrape profiles, request credentials, infer personal attributes, or compile contact lists. If the relevant signal is absent, return no outreach.

## Workflow

1. Verify the role, signal, date, and relation to the ask. A job title is not evidence of a pain point. A like or connection is not consent to a sequence. Do not mention a fact you would not be comfortable sourcing to the recipient.
2. Choose the least intrusive action:
   - **Comment:** Stay under the original post when your answer helps other readers. Address a specific point, add information, and do not append a pitch.
   - **Connection note:** Use it when there is a clear reason to connect but no prior exchange. Name that reason in one sentence. Do not attach a meeting request.
   - **One-to-one message:** Use it for a requested resource, an existing conversation, or a specific professional reason that justifies a personal message. Start with the real context, give one useful item, and make the smallest relevant ask. For a requested resource, deliver it without requiring a call.
3. Write in the user's voice and check it against the original signal. Remove an opener if it could be sent to everyone in the same job. Do not fake a referral or imply the recipient made a request they did not make. Confirm the composer limit before sending a note.
4. Follow up only when a person expects a response or there is a substantive update tied to the exchange. Do not continue after a decline or send a repeated nudge after silence. Do not use automated comments, invitations, or DMs, and do not ask other accounts to engage.

## Example

Context: An operations lead asked in their post for ways to detect stale CRM handoffs. Public reply: “Try using the time since the last owner change, not since the last note. A note can keep a stuck handoff looking active.” If they ask you to send the checklist, draft a message with the checklist and its scope. If all you know is that they recently changed jobs, skip the pitch.

## Output and review

Return the action or no-send decision, source and date, what the recipient asked for if anything, the exact draft, and the condition to stop. Ask the user to review and send manually; do not queue a sequence. If later measuring results, count distinct people who had a relevant exchange over the number actually contacted in the window. Do not count acceptance alone as interest.
