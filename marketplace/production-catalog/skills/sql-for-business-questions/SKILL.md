---
name: "SQL for Business Questions"
description: "Turn a business question into a read-only SQL query with a clear grain, defensible joins, and totals you can check."
---

# SQL for Business Questions

## When to use

Use for an answer that must be reproduced from tables. Use Metric Definition and Driver Tree first if the meaning of the metric is in dispute.

## Inputs

- The decision, output grain, date range, reporting timezone, and SQL engine.
- An authorized warehouse connection and table definitions, or an uploaded schema with keys, sample rows and known totals.

## Steps

1. Write the question as a result contract: one row per what, columns and units, event or posting date, inclusions, and denominator. Name any interpretation that would change the result.
2. Confirm primary and foreign keys, cardinality and late updates. Write a source-to-output map before joining. Use half-open time bounds in the reporting timezone; compare against raw timestamps in the correct timezone.
3. Build the base population first. Pre-aggregate each many-side to the join grain. Keep base rows without matches if they belong in the denominator; put restrictions on the optional side in its own query or the join condition, not a filter that silently removes base rows.
4. Write dialect-specific, parameterized SELECT SQL with named stages. Use a safe divide and show the numerator and denominator. Bind parameters; do not interpolate user text. If available, estimate scan cost before executing. Run a bounded read against approved sources only.
5. Reconcile row counts and additive totals before and after each join. Check for nonunique keys, unmatched keys and records on the time boundary. Hand-check a small set against source records.

## Checks

A three-line $60 order joined to two payments is still one $60 order. A distinct order count can look correct while revenue doubles. Report both checks; neither replaces the other.

## Output

Return the decision answer if executed, SQL and bound values, grain and filter notes, reconciliation results, and one follow-up if needed. Mark an unrun query as unverified and name the check to run next.

## Approvals and stop conditions

Do not write to the warehouse or expand scope to a sensitive or costly scan. If the join path, permissions, or budget are unclear, stop at a query draft or ask for a small approved extract.

## Research

Anthropic Knowledge Work Plugins, Data: Write Query, for dialect and schema discovery.
