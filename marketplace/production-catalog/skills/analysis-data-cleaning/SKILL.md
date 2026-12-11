---
name: "Analysis Data Cleaning"
description: "Make a reproducible clean copy with explicit transformations, quarantined records, and reconciled totals."
---

# Analysis Data Cleaning

## When to use

Use when records must be repaired for a named analysis. Use Data Quality Review to diagnose fitness without applying changes.

## Inputs

- An approved read-only source or uploaded file, target schema, intended grain, and accepted validation thresholds.
- Business rules for duplicates, locale, units, missing values, and invalid records. Ask if a choice would materially alter totals.

## Steps

1. Profile the original: shape, inferred and expected types, uniqueness, missingness, parse failures, and control totals. Snapshot source version and source row IDs so every change is traceable.
2. Define rules before transformation. Preserve leading zeroes in identifiers, parse text dates with explicit locale and timezone, and keep NULL distinct from zero. Standardize currencies only when a rate and rate date exist.
3. Resolve duplicate records only with a stated business key and tie rule. Keep histories at their true grain; quarantine conflicting ties. Log each rule with affected count and masked examples.
4. Apply the rules in a repeatable script, query, or workbook transformation to a new location. Keep rejected rows with reason codes; never silently drop them or reset unknown values.
5. Check counts before and after each filtering step, post-clean uniqueness, required fields, and totals by unit. Rerun against unchanged input and compare output. Report any intentionally changed totals with a bridge.

## Checks

After first-hit quarantine, input rows equal clean plus rejected plus explicitly removed duplicates, if no rows are split or combined. When there is a split or merge, show both row and entity reconciliation.

## Output

Return the clean copy, transformation recipe, rejection summary, and before/after reconciliation. If execution was not possible, return the proposed recipe marked unrun.

## Approvals and stop conditions

Do not overwrite the source or send row-level data elsewhere. Quarantine ambiguity; do not impute values or collapse conflicting identities without an approved rule.
