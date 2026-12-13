---
name: "Cohort Retention Analysis"
description: "Measure return behavior by cohort age, with mature denominators, explicit return rules, and comparable curves."
---

# Cohort Retention Analysis

## When to use

Use to compare whether users or accounts return after first value, signup, or purchase. Use Churn Driver Analysis for a defined loss event and its possible drivers.

## Inputs

- Authorized event data or an export with stable entity key, event name, timestamps, and observation cutoff.
- An entry event, value-bearing return event, counting unit, reporting timezone, and return rule.

## Steps

1. Define day or week zero and choose exact-period, rolling (on or after), or continuous retention before counting. For rolling retention, use a common finite follow-up horizon so older cohorts do not get extra chances to return.
2. Find the first eligible entry using available history before filtering to the reported cohort range. If history starts too late to establish first entry, describe cohorts as first observed. Freeze acquisition dimensions at entry.
3. Build one row per entity in the entry set. Count each entity at most once per age cell, with return after entry. Say whether the anchor event can count in period zero.
4. Create an age grid and mark cells pending until the entire cohort has the required follow-up and data has arrived. Keep eligible cohort size visible. Pool comparable cells with summed return counts divided by summed eligible entities.
5. Compare like ages for like segments. Test whether acquisition mix, instrumentation, or cadence changed before proposing a product explanation.

## Checks

With 40 returns among 100 mature entities and 5 among 10, pooled retention is 45/110, not the average of 40% and 50%. A pending week four is not a zero.

## Output

Return an age-by-cohort table with counts and rates, a curve with the same age axis, the cutoff and maturity rule, and the largest comparable change with a next check.

## Approvals and stop conditions

Keep raw identities out of reports. If you cannot link entry and return reliably, report the coverage gap rather than inferring retention from aggregate active users.

## Research

Andrew Chen's cohort playbook and Lenny Rachitsky's X thread on retention, for cohort comparisons and why benchmarks must match product context.
