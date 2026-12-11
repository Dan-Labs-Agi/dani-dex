---
name: "Support Ticket Taxonomy"
description: "Design or audit support ticket tags with clear definitions, examples, coverage checks and a safe migration map."
---

# Support Ticket Taxonomy

## When to use

Use before reporting on ticket trends or when tags are inconsistent. Use Support Queue Routing for live routing rules.

## Inputs

Read the current taxonomy, rules and a ticket sample in the helpdesk, or use a redacted export plus a list of tag definitions and reports that depend on them. Identify multiple channels, case ages and high-impact edge cases in the sample.

## Steps

1. Split dimensions: customer intent, product area, issue type and resolution reason. Keep priority and owner in their own fields. Do not encode customer identities or one-off issue text in tags.
2. Define a short plain-language test and two examples per tag, including one exclusion. Allow unknown when facts are missing; review unknowns rather than forcing a tag.
3. Replay a mixed sample. Have another reviewer independently classify a subset if available, compare agreement per field, and resolve ambiguous boundaries before rollout.
4. Map each legacy tag to keep, rename, split, merge or retire. If a split cannot be inferred reliably, retain the old tag as legacy or mark unknown. Note impacts to queues, macros and reports.
5. Propose a pilot, owner, review date and rollback. Keep versioned definitions so reporting windows remain interpretable.

## Output

`Field / tag | Definition | Include | Exclude | Legacy mapping | Sample count and disagreements | Owner`

Example: “billing/receipt is for obtaining proof of paid charges; exclude invoices for unpaid balances and claims of duplicate payment.”

## Approvals and stop conditions

Do not bulk retag, edit rules or backfill history without approval and a rollback plan. Do not report sample agreement when no independent review took place.

## Common failures

Tag synonyms for the same issue, tags that hide product vs process differences, and retroactive relabeling that silently changes trend denominators.

## Source and adaptation

Zendesk reporting and tagging guidance and public Reddit helpdesk tag-audit discussion informed the sample and versioning steps.
