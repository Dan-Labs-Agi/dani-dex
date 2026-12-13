---
name: "Product Requirements Document"
description: "Write a PRD and behavioral spec from discovery evidence, with scope boundaries, measurable outcomes, and requirements that design and engineering can verify."
---

# Product Requirements Document


## When to use

Write a decision-ready PRD before a team commits to a solution, or add a behavioral spec when the team has agreed on a direction. Use Build Spec for the implementation details of a design frame.

## Inputs

Read the supplied brief, research, usage data, and design. Use the named workspace docs or issue tracker if available. Ask for the affected users, decision owner, and constraints if the sources do not say. Label unsupported claims as assumptions.

## Steps

1. Write the decision and the customer problem in one paragraph. Cite one observation of the current workflow. Describe what happens if the team does nothing.
2. Set the outcome: eligible population, baseline and period, target and date, and one adverse outcome to monitor. Mark an unknown baseline and assign a measurement task before approval.
3. Compare the proposed direction with the current workflow and at least one credible alternative. Record why one option wins and what evidence would reverse that choice.
4. Define the time budget and split scope into required for first release, later, and out of scope. Put each dependency or unresolved choice next to the requirement it blocks.
5. For each required behavior, name the actor, trigger, system response and pass condition. Cover empty, error, permission, and recovery states where relevant. Specify data retention, accessibility and compatibility constraints when they affect the behavior. Leave implementation choices open unless the constraint requires one.
6. List the value, usability, feasibility and business viability risks. Give the responsible reviewer and the cheapest next check for each open risk. Keep the PRD in draft until the owner decides.

## Output

```
Decision and owner:
Customer and problem (evidence):
Outcome (baseline → target by date) and guardrail:
Alternatives and trade-off:
Time budget / required / later / out of scope:
| ID | Actor and trigger | Expected behavior | Pass condition | Dependency |
Measurement and rollout:
| Open risk or question | Owner | Check or decision date |
```

## Checks

Do not treat a request as proof of demand. Do not write an adjective such as “fast” without a threshold or an open question. Do not turn unanswered questions into requirements or mark the document approved without approval.

## Source and adaptation

Original workflow informed by phuryn/pm-skills, Basecamp Shape Up, and SVPG's account of the product model at Amazon.
