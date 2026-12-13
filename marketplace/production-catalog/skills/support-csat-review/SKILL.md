---
name: "Support CSAT Review"
description: "Calculate support customer satisfaction with response rate, explain credible shifts and recommend actions from scored tickets."
---

# Support CSAT Review

## When to use

Use for a periodic ticket satisfaction review. Use Support Churn Signal Handoff for individual cases at risk and Support Voice of Customer Report for recurring product themes.

## Inputs

Read the satisfaction report and its metric definitions in a signed-in tab, or use a redacted export with responses, invitations, ticket IDs, dates and segments. Get the scale, positive threshold, survey cohort, response window and deduplication rule.

## Steps

1. Choose a consistent cohort and cutoff. Separate invited, submitted and valid scored responses. Remove test entries and handle repeats per policy; report what was excluded.
2. Compute positive ratings divided by valid scored responses and valid responses divided by invitations, if those fields support that definition. Show raw counts, and mark missing or zero denominators as unavailable.
3. Compare equivalent periods and segment by queue, issue type or channel. Note coverage shifts, response bias and sparse groups. Show percentage-point changes and avoid causal claims or agent ranking on thin samples.
4. Read a sample of low and high scores and tag the visible driver: support process, product or policy, mixed, or unknown. Keep non-response separate from dissatisfaction.
5. Assign one corrective action per material finding, with an owner and follow-up measure. Treat a single serious case as a case to review, not a population trend.

## Output

`Period | Invited | Valid scores | Positive scores | CSAT | Response rate | Main driver and evidence | Action / owner`

Example: 42 positive of 50 valid replies gives 84% CSAT; 50 of 250 invitations gives a 20% response rate. Report both.

## Approvals and stop conditions

Do not change scores, re-survey to remove bad ratings or contact a customer without approval. Remove identifying details and avoid reporting tiny slices that expose individuals.

## Common failures

Using all tickets as the CSAT denominator, reading a drop as agent failure when response mix changed, or treating survey responses as a representative sample without evidence.

## Source and adaptation

Intercom's Customer Service Metrics guide and the customer-support-ops skill on GitHub informed the separate response-rate and score checks.
