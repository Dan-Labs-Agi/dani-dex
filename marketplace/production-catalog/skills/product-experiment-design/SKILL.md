---
name: "Product Experiment Design"
description: "Design an in-product A/B test with stable assignment, an explicit measurement plan, safety rules and checks for invalid or inconclusive results."
---

# Product Experiment Design

## When to use

Use for a causal product decision with enough eligible traffic and a comparison that the product can expose safely. Use GTM Test Plan for channels, offers, or messaging outside the product.

## Inputs

Use supplied exposure counts, baseline data, assignment options, guardrail history and product constraints, or read the named experiment and analytics tools. Ask which decision changes, and how large an effect is worth shipping.

## Steps

1. State the decision, mechanism and control versus variant behavior. Choose the smallest independent unit: use workspace assignment rather than user assignment when members share the treatment. Define eligibility before assignment and keep assignment stable.
2. Write a primary metric and guardrails with denominators, attribution windows, units and exclusions. Record assignment and exposure separately. Prespecify the primary analysis on eligible assigned units; use exposure-based analysis only with a justified, unbiased triggering rule.
3. Specify a fixed-horizon or valid sequential design before launch. State baseline and variance, minimum worthwhile effect, power and error rates, allocation, required sample and expected duration. Use a documented calculation that accounts for clustered units when relevant. If required inputs are missing or the window is infeasible, propose research or a monitored pilot without a causal claim.
4. Define launch checks: log the right arm before use, reconcile allocation, and test that events fire in both arms. Prespecify safety stops and the decision rule. Do not stop at the first encouraging result under a fixed-horizon design.
5. Before interpretation, check sample ratio mismatch, missing data, contamination and time for outcomes to mature. Diagnose allocation anomalies rather than changing exclusions afterward.
6. Report the estimate, uncertainty interval, guardrails and execution deviations. Distinguish meaningful improvement, evidence against a worthwhile effect, inconclusive results, and invalid execution. Label secondary or segment findings exploratory unless prespecified and accounted for.

## Output

```
Decision / hypothesis / control / variant:
Eligibility / randomization unit / allocation / exposure log:
| Outcome | Formula and window | Threshold | Analysis role |
Design and calculation assumptions / expected duration:
Integrity checks / safety stops / decision rules:
Result (leave blank until complete) / uncertainty / recommendation:
```

## Checks

Do not fabricate sample sizes, promote a secondary metric after seeing results, or imply that no significance proves equivalence. Do not change flags or launch a test without authorization.

## Source and adaptation

Original workflow informed by Ronny Kohavi's A/B testing guide on Lenny's Podcast and Safe Velocity.
