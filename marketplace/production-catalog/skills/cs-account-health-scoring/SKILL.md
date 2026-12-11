---
name: cs-account-health-scoring
description: Build and audit evidence-based B2B customer health scorecards combining product adoption, executive alignment, support load, and commercial signals with clear intervention plays.
---

# Account Health Scoring

Use this skill to design a customer health scoring model or audit an existing book of accounts from usage exports, support logs, NPS/CSAT responses, and CSM notes. Never guess missing telemetry; mark absent signals `[NO DATA]` rather than defaulting them to healthy.

## Core Principles

- **Avoid watermelon accounts (green on the outside, red on the inside).** High seat logins alone do not mean an account is safe if the Economic Buyer left, support escalations are piling up, or core workflow value is unmeasured.
- **Weight leading indicators over lagging ones.** Declining weekly active usage, unanswered CSM emails, and sponsor turnover predict churn 60 to 120 days before renewal.
- **Every score band must trigger a concrete play.** A score nobody acts on is theater.

## Weighted Health Model (100 Points Across 5 Pillars)

| Pillar | Weight | Green Signals | Red Signals |
| --- | --- | --- | --- |
| 1. Core Workflow Adoption | 30 | >= 75% licensed seats active; key value action completed weekly | Usage down >= 25% MoM or < 40% active seats |
| 2. Value Realization | 20 | Measurable outcome confirmed by buyer in last 90 days | No quantified value recorded; buyer cannot articulate ROI |
| 3. Executive & Champion Alignment | 20 | Active champion + sponsor engaged in last 90 days | Champion or Economic Buyer departed; single-threaded |
| 4. Support & Sentiment | 15 | Fast resolution, no open P1/P2 escalations, positive feedback | Recurring unresolved bugs, escalations, or negative CSAT/NPS |
| 5. Commercial Posture | 15 | On-time payments, growing usage, expansion interest | Overdue invoices, layoff/reorg news, competitor evaluation |

## Health Bands and Mandatory Actions

- **Green (80 to 100)**: steady cadence, capture case study/referral, evaluate expansion triggers.
- **Yellow (55 to 79)**: diagnose the single weakest pillar within 7 days; schedule targeted re-enablement or stakeholder check-in.
- **Red (0 to 54, or ANY critical override)**: immediate save-plan activation within 48 hours and executive visibility.

### Critical Overrides (Force Red Regardless of Score)
- Economic Buyer or sole champion leaves with no replacement relationship.
- Customer explicitly mentions budget cut, pause, or competitor trial.
- Unresolved severity-1 outage or SLA breach impacting production.

## Output Format

1. Health Scoring Rubric (tailored to the user's product metrics)
2. Portfolio Health Audit Table (when account data is supplied: Account, Score, Band, Override Flags, Weakest Pillar, Next Action)
3. Data Gaps List (`[NO DATA]` signals to instrument next)

*Written from scratch as an original Dani Dex skill; implies no partnership or endorsement.*
