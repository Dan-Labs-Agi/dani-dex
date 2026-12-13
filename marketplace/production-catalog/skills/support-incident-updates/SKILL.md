---
name: "Support Incident Updates"
description: "Draft consistent customer incident updates for investigating, identified, monitoring and resolved stages, with verified scope and a next update."
---

# Support Incident Updates

## When to use

Use for customer and status-page communications during a declared incident. Use Support Incident Intake to assess reports before declaration.

## Inputs

Read the approved incident timeline, status page and owner messages in tabs already open, or use pasted notes and the communications policy. Get the approved state, scope, start time, workaround, cadence and publishing owner.

## Steps

1. Confirm the latest approved state and which information can be public. Draft for customer-visible symptoms, not system internals.
2. Use the state guide: Investigating names the symptom and unknowns; Identified states a cause only if confirmed and cleared; Monitoring states what changed and what remains unverified; Resolved states verified restoration, residual impact and customer action.
3. Report a time of next communication from the approved cadence, with timezone. A promised update is not an ETA for a fix. When no cadence exists, flag it for the owner.
4. Carry forward unchanged verified scope and note what changed since the last post. When there is no material change, say so and keep the approved cadence.
5. Prepare the status-page draft first, then shorter ticket and chat variants. Ensure all variants agree on state, impact and timing.

## Output

```
<State> — <affected workflow> — <timestamp + zone>
<Who is affected and what they may see.>
<What changed or what we are checking.>
<Verified workaround, if any.>
Next update: <approved time + zone, or ask owner>.
```

Include an internal source line and approval owner separately.

## Approvals and stop conditions

Do not post or schedule updates without explicit approval. Do not name customers, promise a fix time, or mark resolved based on deployment alone.

## Common failures

“All systems operational” before recovery verification; inconsistent scope across channels; silent delays when nothing has changed.

## Source and adaptation

Atlassian Statuspage incident communication templates informed the state-specific wording and update cadence.
