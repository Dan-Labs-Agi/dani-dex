---
name: "Product Backlog Refinement"
description: "Prepare a bounded queue of product work for the next planning session by splitting work, exposing dependencies, and checking readiness against available capacity."
---

# Product Backlog Refinement

## When to use

Use to refine the top of a product backlog before sprint or cycle planning. Use Product Prioritization if the outcome and ranking rules are still in dispute.

## Inputs

Read supplied backlog, product goal, recent throughput, availability and current commitments, or the named issue board. Ask about capacity, mandatory work, and who owns decisions about scope and readiness.

## Steps

1. Review the next planning window, not the entire backlog. Reserve capacity for known support, incidents and unfinished work. Use observed throughput where available; distinguish a forecast from a commitment.
2. For each candidate, identify the outcome and the smallest independently useful slice. Merge duplicates with a link to the original request. Write deferred cases where the split changes the first delivery.
3. Check whether the actor, expected behavior, acceptance checks, dependencies and required decisions are clear. Check with design, engineering or other owners if their agreement affects readiness. An item that needs learning becomes a time-boxed investigation with a question and expected result.
4. Set statuses: ready, needs input, blocked, or defer. Give each blocked or uncertain item a next action and owner. Order ready items around dependencies; identify what drops if capacity changes.
5. Return a proposed queue plus unresolved questions and alternatives. Do not edit or close tickets, assign people, or commit a sprint without authorization.

## Output

```
Goal / window / capacity assumptions / mandatory work:
| Queue order | ID and slice | Outcome | Dependency | Readiness | Next action and owner |
First items to defer if capacity drops:
Questions to resolve in planning:
```

## Checks

Do not inflate capacity with estimates from unavailable contributors. Old age is not a reason to commit to a stale request. Do not mark work ready because all fields are filled if people still disagree about the behavior.

## Source and adaptation

Original workflow informed by Scrum.org's backlog refinement guidance and Bill Wake's story splitting methods.
