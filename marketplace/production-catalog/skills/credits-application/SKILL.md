---
name: "Credits Application"
description: "Write a credit or grant application from a reusable, honest evidence pack. Short plain copy: one paragraph on the product, one on the workload, one on why this provider. Answers the form's actual question and never invents a number. Lists every claim the founder must confirm. It never submits."
---

# Credits Application

## When to use

- A program passed Credits Triage as "apply" and the user wants the application written.
- Building or updating the evidence pack the team reuses for every application.
- Not for finding programs. Use Credits Triage. Not for chasing a reply. Use Credits Follow-up.

## Inputs

1. **The program and its form.** The questions as the page shows them, or pasted by the user.
2. **The evidence pack.** A description of what the team builds, who it is for, traction, what the credits would
   be spent on, and a short technical summary. If none exists, build it from facts the user gives, and keep it
   versioned.
3. **The workload.** Model sizes, concurrency, hours per month, and requests per day, as the user states them.
4. **The sending identity.** One dedicated team email on a real company domain. Several programs reject free-mail
   applicants. If the team has none, say so and stop.

## Steps

1. Read the form first. Answer the question that is asked. If it asks how the GPUs will be used, name model sizes,
   concurrency and hours per month, not a vision.
2. Write three short parts: the product in one paragraph, the workload in one paragraph, why this provider in one paragraph.
3. Use numbers only from the user or from public pages they point to. If a number is missing, leave a visible
   gap marked as a question to the founder.
4. Keep copy short, plain and specific. Reviewers skim.
5. List every claim in the application the founder must confirm: traction, users, stars, dates, workload numbers.
6. Update the evidence pack version if a fact changed.

## Checks

- Every number traces to the user or a cited page. Programs verify, and a caught fabrication ends the relationship.
- Each form question has an answer or a marked gap.
- The application matches the form's length limits.
- No claim of traction the user did not give.

## Output

```
Program: <name>. Sent from: <team identity>. Evidence pack: v<n>.

<answers per form question>

Claims to confirm before sending
- "<claim>": from where? Confirm it is current.

Open gaps
- <what the founder must supply>
```

## Approvals and stop conditions

- Never submit a form, send an email, accept terms, enter a card, or pay an entry fee. The founder decides each.
- Do not use a personal email for an application. Ask for the team identity.
- Stop when the form asks for data the user has not given.

## Common failures

- Vision statements where the form asks for a workload.
- Invented or rounded-up numbers.
- A stale evidence pack.
- Sending from a free-mail address.
