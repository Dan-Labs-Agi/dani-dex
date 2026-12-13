---
name: "Investor Financial Model"
description: "Build or audit a driver-based 24-to-36-month startup financial model for fundraising: monthly ARR waterfall (new, expansion, contraction, churn), cohort LTV/CAC and payback, headcount-driven burn, Base/Upside/Downside runway scenarios, Burn Multiple, and AI gross-margin COGS."
---

# Investor Financial Model

Investors do not expect your 36-month forecast to come true to the dollar. They inspect your model to see whether you understand the real levers of your business—how acquisition converts to revenue, what hiring costs, how gross margin behaves at scale, and when cash runs out.

## When to use

- Building a Seed or Series A operating model before opening a Tier 2 data room.
- Auditing an existing spreadsheet model for investor red flags (top-down hockey sticks, missing COGS, unlinked hiring).
- Sizing a raise and verifying how many months of runway the round buys under Base and Downside cases.

## Inputs

- Historical monthly P&L / actuals (6–24 months if available): revenue by stream, COGS, payroll, marketing, software/infra, ending cash balance.
- Current metrics: MRR/ARR, customer count, ACV/ARPA, monthly logo & dollar churn, expansion rate, sales cycle, CAC by channel.
- Planned hires (role, start month, loaded salary + 15–25% benefits/payroll tax) and target raise amount.

## Steps

1. **Separate actuals from forecast.** Lock historical monthly actuals in clearly labeled columns; never blend actuals with projections.
2. **Build a driver-based Revenue & ARR Waterfall (monthly for 24–36 months):**
   - `Ending ARR = Beginning ARR + New ARR + Expansion ARR - Contraction ARR - Churned ARR`
   - Drive **New ARR** from real funnel inputs (e.g., outbound/inbound leads × conversion × ACV, or sales-rep ramp × quota attainment), never an arbitrary "% MoM growth" cell.
   - Compute rolling **GRR** (Gross Revenue Retention) and **NRR** (Net Revenue Retention) every month.
3. **Model true COGS and Gross Margin:**
   - Include hosting, third-party APIs, payment processing, customer support/onboarding labor, and—for AI products—**token/inference and GPU compute cost per active user or query**.
   - Flag if SaaS gross margin is below 70% or AI gross margin lacks a clear path above 60–65% as usage scales.
4. **Build the Headcount & Operating Expense Plan:**
   - Tie every planned hire to a specific month, department (R&D, S&M, G&A), and fully loaded cost (base × 1.15–1.25).
   - Add non-headcount OpEx (marketing spend linked to CAC, cloud/dev tools, legal/accounting, office/travel).
5. **Compute Investor Efficiency Benchmarks:**
   - **Net Burn & Runway:** `Net Burn = Cash In - Cash Out`; `Runway = Ending Cash / Avg Monthly Net Burn`.
   - **Burn Multiple (David Sacks / Craft):** `Net Burn / Net New ARR` (<1x elite, 1–1.5x strong, 1.5–2x acceptable early, >2.5x red flag).
   - **CAC Payback:** `CAC / (Monthly ARPA × Gross Margin)` (<12 months strong for SMB, <18 months for enterprise).
   - **SaaS Magic Number:** `(Current Quarter ARR - Prior Quarter ARR) × 4 / Prior Quarter S&M Spend` (>0.75 efficient, >1.0 strong).
   - **Rule of 40 (Series A/B+):** `YoY Revenue Growth % + Free Cash Flow Margin %`.
6. **Build 3 Scenarios (Base, Upside, Downside):**
   - **Base:** Realistic execution matching recent conversion and ramp actuals; round buys 18–24 months of runway plus next-round milestones.
   - **Downside:** 30–50% slower new bookings or 2x churn; show the explicit **cash-preservation trigger** (hiring pause / spend cut) that keeps the company alive.
   - **Upside:** Faster conversion or higher expansion; show what extra spend unlocks it.

## Output

1. **Model Architecture & Tab Spec** (Assumptions, Historicals, ARR Waterfall, Cohort LTV/CAC, Headcount, Monthly P&L & Cash Flow, Scenario Summary).
2. **Key Formulas & Assumptions Table** (every driver with current actual, Base, Downside, Upside values).
3. **24-Month Summary Table** (Quarterly ARR, Gross Margin %, Net Burn, Ending Cash, Runway, Burn Multiple, Headcount).
4. **Investor Red-Flag Audit** (specific realism gaps to fix before sharing).

## Approvals and stop conditions

- Never fabricate historical actuals or bank balances; mark missing inputs as `[NEED ACTUALS]`.
- Include a clear note that projections are management estimates, not audited GAAP financial statements; consult a CPA for tax/audit compliance.

## Common failures

- **Top-down growth formulas:** Typing `=prev * 1.20` for 36 months with no hiring or marketing spend behind it.
- **Ignoring ramp time and sales cycles:** Assuming a newly hired AE closes full quota on day 1.
- **Hidden AI COGS:** Burying LLM/GPU bills in G&A instead of COGS, which investors immediately catch in diligence.

## Sources and craft

- Synthesizes Sequoia investor-ready forecast methodology, Bessemer Cloud Index efficiency metrics, Craft Ventures Burn Multiple, and a16z SaaS/AI metrics guidance.
