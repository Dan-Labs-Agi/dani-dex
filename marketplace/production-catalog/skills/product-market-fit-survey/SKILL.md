---
name: "Product-Market Fit Survey"
description: "Plan and interpret a product-market fit survey for a defined cohort, with response counts, selection bias, and evidence to guide what to improve."
---

# Product-Market Fit Survey

## When to use

Use when customers have enough experience to judge the product's core value and the team wants to learn for whom it matters most. Do not use a survey alone to declare product-market fit.

## Inputs

Read supplied eligibility data, prior invites and responses, or use the named analytics and survey tools. Define meaningful usage, invitation window and one respondent unit. Ask what product choice the survey will inform.

## Steps

1. Specify eligibility before looking at results. Choose a recent period and a usage threshold justified by the product cadence. Track how the invited subset differs from the overall customer base; consider churned and inactive users separately where relevant.
2. Ask neutrally how the respondent would feel if they could no longer use the product. Offer very disappointed, somewhat disappointed and not disappointed. If you add a no-longer-use or not-applicable response, specify its treatment in advance and report its count separately.
3. Ask open follow-ups about the main benefit, who benefits most, and what blocks greater use. Do not reveal a benchmark in the invitation. Do not send the survey without approval.
4. Report eligible, invited, completed and valid response counts, response rate and duplicate or excluded counts. Compute very disappointed divided by valid responses with the prespecified rule. Show segment denominators and avoid strong conclusions for small or skewed samples.
5. Compare the strongest segment's main benefits with the obstacles cited by somewhat disappointed users who value the same benefit. Propose improvements and a repeat survey with the same eligibility rules. Cross-check with use and retention before making broad claims.

## Output

```
Decision / eligibility / survey window / invitation method:
Questionnaire and exclusion rule:
| Cohort | Eligible | Invited | Valid responses | Very disappointed | Share | Caveats |
Core benefit / blockers / next product hypothesis:
Comparison and next survey date:
```

## Checks

Use the 40% benchmark as a heuristic, not a certification or a reason to select favorable respondents. For an unrun survey, leave counts blank. Do not report a change across waves as progress if the sample or question changed without explanation.

## Source and adaptation

Original workflow informed by Reforge's Superhuman PMF case and Lenny's PMF guide.
