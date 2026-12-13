---
name: "Product Release Notes"
description: "Draft customer-facing release notes with verified availability, practical actions, and separate handling for breaking changes, migrations, and phased rollout."
---

# Product Release Notes

## When to use

Use for versioned customer notes, an in-app update, or upgrade guidance. Use Launch Notes for the internal checklist from merged work and Product Launch Plan for go/no-go decisions.

## Inputs

Read the supplied release manifest, accepted issues, rollout records and support instructions, or open the named repository and release tracker. Ask for the release window, audience, and channels. A merge alone is not availability evidence.

## Steps

1. Build a fact table per change. Check the delivered version or flag, eligible plans and platforms, and proof that the behavior shipped. Sort changes into available, rolling out, preview, and not confirmed.
2. Keep only changes with a user-visible effect. Group by customer job or by new, improved, fixed, and action required. Combine multiple fixes for the same symptom. Use clear customer terms instead of internal project or issue names.
3. Lead with the outcome and the action, when there is one. For a breaking change or removal, name affected users, last compatible version or cutoff, action before upgrade, and validated migration help. Keep known limitations visible.
4. Use present tense for available behavior. Qualify staged access with the current cohort and do not give unsupported completion dates. Provide public docs and separate any internal evidence links.
5. Check versions, commands, access conditions, dates and links against the sources. Return a draft and an internal list of items held for confirmation. Never publish notes without approval.

## Output

```
[Version or date] — [what changes for this audience]
Availability: [plans, platforms, rollout status]
Action required: [who, action, deadline, help]
New / Improved / Fixed: [outcome and how to use it]
Known limitations: [confirmed bounds]
Internal verification: [item → source or hold reason]
```

## Checks

Remove private links, account names and unapproved commitments from customer copy. Never silently omit a verified breaking change; resolve uncertain migration instructions before publication.

## Source and adaptation

Original workflow informed by GitHub's release note content guide and GitHub Desktop's release note practice.
