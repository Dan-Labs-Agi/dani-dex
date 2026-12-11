---
name: "Support Incident Intake"
description: "Group related support reports, separate confirmed service impact from suspected patterns, and prepare the incident lead's intake."
---

# Support Incident Intake

## When to use

Use when similar tickets arrive together or a single high-impact report needs incident review. Use Support Incident Updates after the response owner confirms a communications path.

## Inputs

Read affected tickets, current incident history and service health in tabs the user opened, or use pasted reports, monitor summaries and the team's incident thresholds. Get timestamps, product areas and known workarounds.

## Steps

1. Build a time-ordered sample: first observed vs first reported, affected action, error signature, service or region, and distinct affected accounts. Count tickets and accounts separately.
2. Search approved existing incidents before proposing a new one. Link by symptom, time and component; keep plausible but unmatched reports separate. Do not merge cases or erase their histories.
3. Apply the team's escalation threshold. If none is available, surface credible data loss or a critical blocked workflow immediately for owner review; do not invent a count threshold.
4. Mark each claim reported or independently verified, with its source. An unaffected test tests only that path; it does not invalidate reports from another region or build.
5. Prepare an incident intake with the evidence and the question the response lead must answer. Name who keeps customer replies and the queue covered.

## Output

`Potential incident | Existing incident match | First seen (zone) | Confirmed / possible scope | Ticket and account counts | Workaround and verification | Lead decision and support owner`

Example: `5 export tickets, 3 distinct accounts; 2 failures verified in one region since 13:10 UTC; other regions not checked.`

## Approvals and stop conditions

Do not declare an incident, page on-call or post status without approval. Tag credible security or data-loss reports for the restricted path without including sensitive details in a broad note.

## Common failures

Counting duplicates as separate accounts, extrapolating from a small sample, or waiting for a second report when policy already requires urgent review.

## Source and adaptation

Atlassian's incident management guidance informed the impact timeline and the separation of intake and declaration.
