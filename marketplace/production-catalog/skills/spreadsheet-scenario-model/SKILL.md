---
name: "Spreadsheet Scenario Model"
description: "Build a traceable spreadsheet with separate assumptions, formulas, and outputs, plus scenarios and break-even checks."
---

# Spreadsheet Scenario Model

## When to use

Use when a team needs to see how changes in drivers affect an outcome. Use Business Forecast for a historical prediction with tested uncertainty.

## Inputs

- The decision, spreadsheet format, model period and currency, known inputs and plausible bounds.
- An approved workbook or uploaded inputs. If neither is available, return a workbook layout, formulas, and a list of missing values.

## Steps

1. Define each output and its units. Lay out inputs, calculations, and results separately. For each assumption, record its source, date, owner, unit, and low, base and high values.
2. Build formulas from drivers. Put hard-coded values only in the inputs. Reference each input once by a stable cell or named range. Keep actuals separate from modeled values and lock the changeover date.
3. Set up a scenario selector. Define scenarios with internally consistent inputs; do not pick every best case if the drivers cannot coexist. Use a one-driver sensitivity table to show which assumption has the largest effect.
4. Find a break-even value if the model supports one. State the constraint and domain. In a staged pricing model, solve within each tier or show that the target is unreachable within valid inputs.
5. Test a known historical case, zero volume, a boundary tier, and a missing input. Check that formulas copy across periods and that subtotals tie to the result. Surface invalid inputs rather than hiding all errors with an error handler.

## Checks

A 10% lift in rate from a 20% base gives 22%, not 30%. Check percentages, units and monthly versus annual rates at references.

## Output

Return the workbook or formula spec, assumptions table, comparison of scenarios, sensitivity and break-even results, and a check table.

## Approvals and stop conditions

Write a new copy, not the source. Do not add macros, external data links, or overwrite a shared workbook without approval.
