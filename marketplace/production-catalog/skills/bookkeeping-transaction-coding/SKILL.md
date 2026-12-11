---
name: "Bookkeeping Transaction Coding"
description: "Prepare a bookkeeping coding batch from bank, card, and receipt exports. Match internal transfers, handle split purchases and refunds, and queue ambiguous transactions for review."
---

# Bookkeeping Transaction Coding

## When to use

Use for uncoded transactions before reconciliation. This skill proposes entries; it does not prove the bank balance or close the period.

## Inputs

Read authorized ledger, bank and card exports or ask for masked files. Get the entity, accounting period, chart of accounts, coding policy, prior reviewed examples and receipts. A bank memo alone is not proof of business purpose or tax treatment.

## Steps

1. Preserve the source transaction ID, account and import batch. Flag repeat IDs or probable duplicate imports before coding; same-day purchases for the same amount can be legitimate.
2. Pair both legs of internal transfers and card payments using account, amount and settlement window. Match refunds to the original purchase and processor deposits to the existing clearing records. Do not book any of these again as sales or expense.
3. For purchases, use receipt line items and the chart of accounts. Split mixed charges by category and entity, and keep tax, fees and foreign-currency amounts distinct when supported. Flag personal or intercompany items rather than guessing their treatment.
4. Mark each row `supported`, `needs receipt`, `policy question`, or `possible duplicate`. Show which evidence or policy supports each proposed code. Flag a repeat pattern for an automation rule only after review of exceptions.

## Checks

- Opening batch total equals the sum of proposed rows and exceptions by source account and currency. Splits sum to the original amount.
- Unsupported categories and uncertain tax treatments stay out of the import draft. Do not post, delete or change a prior period.

## Output

| Source ID | Entity and currency | Amount | Proposed account and split | Evidence | Status / question |
| --- | --- | ---: | --- | --- | --- |

Return a review-ready batch, exception totals, and a list of receipt requests grouped by owner.
