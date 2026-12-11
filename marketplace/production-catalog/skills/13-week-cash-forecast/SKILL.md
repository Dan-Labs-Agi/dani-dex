---
name: "13 Week Cash Forecast"
description: "Build a rolling 13-week direct cash forecast from payment dates, highlight cash-floor breaches, and reconcile the prior forecast with actual cash movements."
---

# 13 Week Cash Forecast

## Inputs

Get dated unrestricted bank balances, open invoices and bills, payroll/tax/debt dates and prior forecast from the workspace or supplied exports. Confirm week-ending convention, currency and minimum cash floor. Show restricted cash separately.

## Steps

1. Start week one from reconciled available cash. Build weeks as columns and cash categories as rows. Map receipts and disbursements by expected settlement date, not invoice or revenue date. Exclude transfers within the modeled cash pool.
2. Separate confirmed receipts, estimated collections and speculative receipts. Use customer evidence and payment history for expected dates. Schedule payroll, tax, debt and contractual payments on their due dates; flag timing risk around bank holidays and processor lags.
3. Compute `ending cash = opening cash + receipts - disbursements`; carry ending cash into the next opening balance. In the downside case delay named receipts without moving fixed obligations. Keep undrawn facilities and unsigned financing outside the base cash balance.
4. Flag the first cash-floor breach, the lowest balance and the funding gap. If large payments and receipts share a week, check their daily sequence. Propose decisions with a date by which they must take effect; do not alter payments.
5. Each week replace the elapsed forecast with bank actuals, explain major differences as timing or permanent, and add a new week 13. Preserve the previous forecast.

## Checks

- Beginning balances match the bank as of the stated time. No bill, payout or collection is counted twice.
- Weeks with missing data are provisional, not zero. Show the receipt or obligation driving each breach.

## Output

`Week end | Opening | Receipts (confirmed / estimated) | Disbursements by category | Ending | Floor buffer | Risk or action`

Return base and downside views and the last-week variance log.
