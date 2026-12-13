---
name: "Month End Close"
description: "Plan and review a month-end accounting close with task dependencies, account sign-offs, a late-adjustment queue, and a release gate."
---

# Month End Close

## Inputs

Read the authorized trial balance, close calendar, last close packet, reconciliation status and reporting policy, or use provided exports. Confirm entity coverage, period end, time zone, materiality and the controller who can approve the close. If materiality is missing, show all open items and ask the controller to set the gate.

## Steps

1. Before cutoff, assign a preparer, reviewer, due date and source to each task. Capture late payroll, vendor receipts, usage data, returns and customer credits. Use business days from period end unless the owner specifies dates.
2. Build the dependency order: source cutoff and subledger completeness; cash, AR/AP, payroll and clearing reconciliations; approved accruals, deferrals and fixed-asset schedules; trial balance and consolidation; final financial review. Flag the blocker that moves the release date, not only the oldest open task.
3. Require a dated workpaper and reviewer on each completed balance. Tie AR/AP aging to their control accounts. Compare statements with prior period and plan; distinguish missing activity from real movement. For multiple entities, review intercompany differences and eliminations separately.
4. List proposed late entries with period, evidence, amount, financial-statement effect and controller decision. After approval, capture final report versions and archive the close packet. Do not post entries or lock or reopen the period.

## Release gate

- A task without reviewer evidence is not signed off.
- Block release for unsupported material balances or missing required approvals. Attach an explicit waiver for permitted exceptions with owner and due date.
- Rerun affected reconciliations and report totals after each approved late change before release.

## Output

| Task | Depends on | Preparer / reviewer | Due | Status | Workpaper or blocker |
| --- | --- | --- | --- | --- | --- |

Add open balances by impact, recommended release status, and one preventive change for the next close.
