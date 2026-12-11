---
name: "Opportunity Solution Tree"
description: "Map a product outcome to customer needs, alternative solutions, and tests that can rule out the riskiest assumptions before delivery."
---

# Opportunity Solution Tree


## When to use

Use to find more than one route to an outcome. If you only have feature requests, collect the stories behind them before claiming that the opportunity space is known.

## Inputs

Use the supplied outcome, segment and story-based customer evidence, or read the named research workspace. If the outcome has no owner or metric, draft a candidate and mark it for review.

## Steps

1. Put one customer or business outcome at the root. Name its population, measure, and time window. Do not put a deliverable such as “ship search” at the root.
2. Extract customer needs, pain points and desires from episodes. Put similar needs under a broader opportunity, but keep the evidence ID on each leaf. Write “I need to find the latest revision” rather than “I need a search bar.”
3. Choose one opportunity to investigate based on severity, frequency evidence, and contribution to the outcome. Note segment differences and why alternatives are not first. If frequency is unknown, say so.
4. Propose at least two meaningfully different solutions for the chosen opportunity, including a simple workflow or no-build option if credible. Tie each solution to the same need before comparing it.
5. For each solution, state what must be true about value, usability, feasibility or business viability. Pick a high-consequence, weakly supported assumption. Write the smallest test, falsifying observation, owner and date. Move, split or close a branch only after recording what changed.

## Output

```
Outcome [metric, population, window]
  Opportunity [customer need, evidence IDs]
    Solution A
      Assumption → test → falsifying observation → owner/date
    Solution B
      Assumption → test → falsifying observation → owner/date
Chosen branch / rationale / unresolved evidence:
```

## Checks

Separate observed needs from ideas and hypotheses. A better-looking tree does not replace interviews. Do not treat a successful prototype task as proof of demand or record a test as run when it is only planned.

## Source and adaptation

Original workflow informed by Teresa Torres's Opportunity Solution Trees and SVPG's product risk examples.
