---
name: "Survey Response Analysis"
description: "Read survey responses with explicit item denominators, nonresponse checks, and a reproducible theme codebook."
---

# Survey Response Analysis

## When to use

Use on customer or employee survey data when the objective is a descriptive readout and actionable follow-up.

## Inputs

- Questionnaire, target population, invitations, fielding dates, eligibility, skip logic and any supplied survey weights.
- Approved survey access or an export of de-identified responses and available sample frame counts.

## Steps

1. Reconstruct invited, eligible, responded and completed counts. For each item, report the base that saw it and the base that answered it. State whether multi-select totals can exceed 100%.
2. Check duplicates, speed or quality filters against a stated rule, and compare respondent characteristics to the available frame. Do not infer representativeness from volume alone.
3. Report absolute counts and distributions. Use supplied weights only with their target and design documented. Do not apply simple random-sample intervals to a convenience sample as if it were random.
4. Build a short codebook for open text with positive and negative examples, multi-code policy, and a second pass on a sample. Count theme mentions with the base made explicit; include counterexamples and masked snippets only where allowed.
5. Connect findings to a decision and name what selection, question wording or missing follow-up could change it.

## Checks

Thirty selections from 100 respondents is not 30% of invitees. A skipped question is not a negative answer. An anonymous group may still be identifiable from a small cross-tab.

## Output

Return sample disposition, item tables, codebook and theme counts, uncertainty notes, and up to three follow-up actions.

## Approvals and stop conditions

Do not share raw responses or small groups. If skip logic or denominator is unknown, report counts and say what cannot be estimated.
