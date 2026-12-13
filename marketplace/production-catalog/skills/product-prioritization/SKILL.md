---
name: "Product Prioritization"
description: "Choose and apply RICE, ICE, or Kano to compare product bets against one outcome, then explain the cutoff, dependencies, and evidence that could change the order."
---

# Product Prioritization


## When to use

Use when a team needs to choose among comparable product bets. Use Opportunity Solution Tree to find candidate solutions when the customer problem is not yet clear.

## Inputs

Use the supplied backlog, outcome, audience, time horizon, evidence and capacity, or read them in the named planning tool. Ask the decision owner to specify the goal, cutoff, scales, and mandatory work. Keep legal or operational obligations visible but outside the discretionary ranking.

## Steps

1. Normalize the choices. Split bundles if the pieces can ship independently. Group hard dependencies and estimate their combined cost. Remove items unrelated to the outcome and record why.
2. Choose one method per comparison:
   - **RICE** for bets with a comparable audience and effort estimate. Multiply unique eligible reach per same period by per-unit impact and confidence (a fraction from 0 to 1); divide by total team person-months. Use a documented impact scale, such as 3 / 2 / 1 / 0.5 / 0.25, with anchors tied to the outcome.
   - **ICE** for quick comparisons among small experiments. Agree on 1–10 anchors for impact, confidence, and ease; specify the chosen convention and use impact × confidence × ease throughout. Do not compare the result with a RICE score.
   - **Kano** for understanding satisfaction trade-offs. Ask the same respondents how they feel if a capability is present and absent. Use the paired-response matrix to classify must-be, performance, attractive, indifferent, reverse, or questionable responses. Report the distribution by segment and flag ambiguous wording; do not guess the classification from feature names.
3. Attach a source and assumption to each input. Leave an item unscored if essential data is missing; specify how to get it. For scores near the cutoff, recalculate with defensible low and high inputs.
4. Put the proposed cutoff against actual capacity. Record overrides, such as a sequencing constraint, with owner, reason, and displaced work. If the top choices change under plausible estimates, recommend a small evidence-gathering step rather than false precision.

## Output

```
Outcome / audience / horizon / available capacity:
Method, conventions and scale:
| Bet | Inputs and sources | Score or Kano distribution | Range | Dependency | Decision |
Cutoff and overrides:
Evidence that would change the choice:
```

## Checks

Do not use total addressable audience as reach, treat ease as raw effort, or average Kano categories into a score. A ranking informs a decision; it does not approve or schedule work.

## Source and adaptation

Original workflow informed by Intercom's RICE guide, the Kano questionnaire and evaluation table, phuryn/pm-skills, and an archived r/ProductManagement discussion about choosing methods against business goals.
