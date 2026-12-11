---
name: "Business Operations SOP"
description: "Turn a repeated operations handoff into a versioned SOP with named owners, executable steps, exception paths, and a dry-run acceptance checklist."
---

# Business Operations SOP

## When to use

Use when a team hands off recurring work and needs another person to execute it consistently. For a weekly digest of tracked items, use Workflow Playbook.

## Inputs

Take authorized examples of a normal run and a failure, current checklists, role names and any approval rules. Use named workspace records or ask for sanitized notes. Confirm process trigger, scope, owner and the result that proves completion.

## Steps

1. Trace one real run from trigger to handoff. Record who performs each action, what they need, which system is the source of truth, and the evidence that allows the next step. Separate the current process from suggested changes.
2. Write each step as an action with input, role and expected result. Put a gate before irreversible actions. Specify who accepts the handoff, by when, and how to recognize an incomplete or duplicate request.
3. Add exception paths for missing data, denied approval, outage or a missed deadline. Give each a stop point, maximum wait and escalation role. State what is safe to retry and how to check whether it already ran.
4. Ask a second operator to dry-run a normal and an exception case on sample data without external effects. Record expected and observed results, open gaps and owner. Mark the SOP draft until the owner accepts it.
5. Put owner, version, review date and change triggers at the top. Propose one lead-time measure and one quality measure with clear start/end and numerator/denominator where relevant.

## Checks

- A new operator can identify access requirements, stop conditions, completion evidence and escalation without verbal help.
- Do not publish the SOP, change access or act on a real request without authorization.

## Output

`Trigger | Prerequisites | Role | Action | Expected result/evidence | Exception route`

Attach a dry-run log: `Case | Expected | Observed | Gap | Owner | Next review`.
