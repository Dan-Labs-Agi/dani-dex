---
name: "Product Competitive Teardown"
description: "Compare how alternatives solve the same customer job and turn observed workflow trade-offs into product hypotheses instead of copying a feature checklist."
---

# Product Competitive Teardown

## When to use

Use when a team wants to learn why customers choose another workflow and decide what to test. Use Competitor Comparison to answer a vendor selection or feature lookup question.

## Inputs

Use the supplied customer job, named alternatives, test accounts and public documentation. If direct access is unavailable, use public demos or supplied screenshots and mark workflow steps that were not observed. Do not buy access or claim to be a customer without approval.

## Steps

1. Define one comparable scenario: actor, starting state, data, success condition, device and relevant plan. Include a manual workaround or doing nothing when it really competes with the product.
2. Follow the same start-to-value path for each alternative. Record setup, handoffs, failure recovery and actual success. Note when a different plan, role or starting state makes a comparison unfair.
3. Capture evidence per step: date, version or tier, action, outcome, and a link or authorized screenshot. Distinguish observed behavior from vendor claims and reviewer inference. Use “not observed” rather than “absent” when access is limited.
4. Compare time, friction, clarity and trust only where the scenario supports them. Write a likely trade-off for each important difference and an alternative explanation. Do not infer internal strategy or adoption from the interface.
5. Convert findings to product decisions: match a minimum expectation, differentiate for a target segment, leave it alone, or test it. Give a falsifiable test for the most consequential hypothesis.

## Output

```
Decision / segment / comparable scenario:
| Step | Alternative and tier | Evidence and date | Observed outcome | Limit |
| Finding | Customer implication | Trade-off | Product decision or test |
Not checked:
```

## Checks

Do not use fake accounts, private customer data or access outside the user's authorization. Do not count features as wins if they do not help the target customer finish the job.

## Source and adaptation

Original workflow informed by the strategy and competitive landscape workflows in phuryn/pm-skills.
