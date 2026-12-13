---
name: "Support SLA Queue Review"
description: "Find breached and at-risk support SLA clocks, separate paused work from active backlog, and produce a shift action list."
---

# Support SLA Queue Review

## When to use

Use before shift start or during a backlog spike. Use Support Queue Routing to change which queue should handle an issue.

## Inputs

Read a signed-in queue report and the matching SLA policies, or use an export and pasted rules. Get the snapshot time, timezone, schedule, holiday list, ticket event times and policy versions. Ask if the export includes archived or merged records.

## Steps

1. Start from the last trustworthy snapshot. Deduplicate ticket IDs without discarding reopen events; keep one row per ticket and SLA target.
2. Check what starts, pauses, resumes and satisfies each clock. An auto-reply, internal note or transfer does not count unless policy says it does.
3. Class each target as breached, at risk by the team's warning window, on track, paused, or unknown. Show time remaining in the clock's units; do not subtract business hours as calendar time.
4. Sort active actions by severity and time remaining. List unknown clocks and unusually old paused cases separately with the field or customer dependency blocking action.
5. Group by owner and queue. Recommend the smallest action that protects the next deadline and schedule the next review from published coverage.

## Output

`As of: <timestamp + zone>; Coverage: <queues>; SLA targets: <count by state>; Unknown: <count and reasons>`

`Ticket | Target | Clock state | Due | Owner | Next action`

Example: `T-58 | first response | unknown | — | intake lead | confirm holiday schedule before giving a due time`.

## Approvals and stop conditions

Do not change statuses to pause a clock, send an acknowledgment to game the metric, or promise a resolution time. If policy is missing, report ticket age only and label it as age, not SLA attainment.

## Common failures

Mixing first-response and resolution targets, using the current policy for old tickets without checking applicability, or hiding a queue with many unknown clocks.

## Source and adaptation

Zendesk SLA policies and the customer-support-ops skill on GitHub informed the clock and backlog checks.
