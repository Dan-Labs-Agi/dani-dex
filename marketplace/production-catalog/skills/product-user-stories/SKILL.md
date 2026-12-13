---
name: "Product User Stories"
description: "Split product scope into small user stories and write observable acceptance criteria for normal, rejected, empty and recovery paths."
---

# Product User Stories

## When to use

Use when a team has agreed on product behavior but needs handoff-ready slices. Use Acceptance Check later to verify a live implementation.

## Inputs

Read supplied scope, journeys, roles, rules and exclusions, or the named planning board. Ask who benefits, what changes for them, and which requirements are not negotiable.

## Steps

1. Write the story as actor, capability, and user outcome. Start with the simplest useful workflow the user can complete. Split by scenario, rule or journey stage, not by technical component alone.
2. Identify hard dependencies and story boundaries. Use the INVEST checks: independent where practical, negotiable, valuable, estimable, small and testable. Keep work that cannot independently deliver value as a linked task, not a pretend story.
3. Draft acceptance examples in Given / When / Then form. Specify actor or role, initial state, one action, and the visible response. Add denied, empty, partial failure, retry and duplicate submission cases if relevant.
4. Include only approved thresholds, permissions and constraints. If behavior is unspecified, ask a named question and mark the story not ready. Do not turn a proposed solution detail into a requirement.
5. Review the slices in user journey order. Give each criterion an ID, link it to its requirement, and identify the baseline test data needed to verify it.

## Output

```
Story: As [actor], I want [capability] so that [outcome].
Dependencies / exclusions:
| Criterion | Given | When | Then | Requirement |
| Open question | Owner | Blocks readiness? |
```

## Checks

Each Then must be observable and have one interpretation. Verify the slice still delivers value when all other new stories are unavailable. Criteria describe completion; they do not certify that the work is done.

## Source and adaptation

Original workflow informed by Bill Wake's INVEST and the story workflows in phuryn/pm-skills.
