---
name: "Support Macro Library"
description: "Create or audit reusable helpdesk macros with safe variables, eligibility rules, fallbacks and preview tests."
---

# Support Macro Library

## When to use

Use to convert recurring support replies into a maintained library. Use Support Reply for a single ticket and Support Tone Review to revise a sensitive draft.

## Inputs

Read approved replies, macro settings and ticket samples in open helpdesk tabs, or ask for sanitized examples and the current policies. Get the channels, languages, owner and any field changes attached to the macro.

## Steps

1. Group examples by customer intent and required action. Split cases that share wording but require a different policy decision.
2. Name each macro by intent and stage. Write use and do-not-use conditions, linked policy, owner, and review date.
3. Draft the message in three parts: specific acknowledgment, confirmed answer or action, and what happens next. List each variable's source and allowed fallback. Omit a greeting if the name is missing rather than exposing a placeholder.
4. Separate public copy from internal notes, tags, queue actions and status changes. Leave side effects off by default in a new draft.
5. Preview at least an eligible ticket, a ticket with missing data and an ineligible ticket. Check visibility, links, placeholders, promised dates and correct fallback. Retire duplicates only after an owner reviews actual use.

## Output

`Macro | Use / do not use | Draft | Variables and fallbacks | Side effects | Owner / policy / review date | Preview results`

Example: A payment receipt macro can use a masked reference from a verified billing record. If the charge cannot be matched, use a separate verification reply; do not tell the customer the receipt was sent.

## Approvals and stop conditions

Do not publish, apply, send or retire a macro without approval. Never interpolate sensitive account data into a public response or approve a policy exception through a template.

## Common failures

Replying with an unresolved variable, changing ticket status as an invisible side effect, or keeping a stale policy date in a widely used macro.

## Source and adaptation

Zendesk's Using Macros to Update Tickets and the GitHub customer-support-ops skill informed the preview and side-effect checklist.
