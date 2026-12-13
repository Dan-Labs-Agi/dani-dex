---
name: "Data Room Architecture"
description: "Build and audit a clean, staged three-tier virtual data room for startup fundraising—folder taxonomy, file naming conventions, canonical KPI definitions sheet, progressive disclosure gates, and a missing-document red-flag audit—so due diligence accelerates instead of stalling."
---

# Data Room Architecture

A messy or slow-to-assemble data room kills deal momentum and gives a hesitant partner an easy reason to drift. A clean, pre-staged three-tier room signals operational rigor and cuts time from partner meeting to wired funds in half.

## When to use

- Setting up a virtual data room (DocSend, Notion, Google Drive, Carta, Papermark) before launching investor outreach.
- Auditing an existing data room before opening Tier 2 access to serious leads.
- Preparing the confirmatory Tier 3 folder after receiving or nearing a term sheet.

## Inputs

- Target stage (Pre-Seed, Seed, Series A/B) and business model.
- Inventory of documents currently available (deck, memo, model, P&L, cap table, incorporation docs, customer contracts, security docs).
- Any sensitive items (raw customer list, unredacted source code, pending litigation, unresolved IP).

## Steps

1. **Organize the room into 6 numbered top-level folders with strict naming (`YYYY-MM-DD_Category_DocName_vX`):**
   - `01_Overview/` — Pitch deck (PDF), 2–4 page narrative memo, 1-page KPI & Definitions sheet.
   - `02_Financials/` — Trailing 12–24 months monthly P&L, balance sheet, cash/burn summary, 24–36 month operating model (unlocked formulas, not hardcoded PDFs).
   - `03_Metrics_and_Traction/` — Cohort retention tables, ARR waterfall, CAC/payback by channel, anonymized sales pipeline & customer concentration table.
   - `04_Product_and_Tech/` — 12-month product roadmap, high-level system architecture, security/SOC2/GDPR posture summary, demo video link.
   - `05_Cap_Table_and_Team/` — Fully-diluted cap table (including all SAFEs/notes and option pool), org chart, key leadership bios, 12-month hiring plan.
   - `06_Corporate_and_Legal/` — Certificate of incorporation, bylaws, board consents, prior financing docs, IP/PIIA assignments, standard customer MSA, material contracts.
2. **Apply Progressive Disclosure (3 Access Tiers):**
   - **Tier 1 (Post-Intro / Early Interest):** `01_Overview` only (deck, memo, KPI definitions).
   - **Tier 2 (Deep Interest / Pre-Term-Sheet):** Unlock `02_Financials`, `03_Metrics_and_Traction`, `04_Product_and_Tech`, and `05_Cap_Table_and_Team` (keep customer names anonymized as `Customer A, B, C`).
   - **Tier 3 (Confirmatory / Post-Term-Sheet):** Unlock `06_Corporate_and_Legal`, unredacted customer contracts, bank statements, and reference contacts.
3. **Create the Mandatory `README_and_KPI_Definitions.md`:**
   - List every folder and file with its "as-of" date.
   - Define every metric explicitly (how ARR, MRR, NRR, GRR, CAC, active user, and churn are calculated) so investor analysts never dispute your numbers.
4. **Run the Data Room Red-Flag Audit:**
   - Check that numbers in the deck, memo, financial model, and P&L reconcile to the dollar.
   - Flag missing founder/contractor IP assignments, undated files, PDF-only financial models, unredacted customer PII in Tier 2, or stale numbers older than 30 days.

## Output

1. **Staged Folder Tree & Access Matrix** (Folder → Exact Files → Tier 1 / Tier 2 / Tier 3 gate).
2. **`README_and_KPI_Definitions` Draft** ready to drop into `01_Overview/`.
3. **Readiness & Red-Flag Checklist** (Ready / Missing / Needs Reconciliation, prioritized by what investors check in the first 48 hours).

## Approvals and stop conditions

- Never place raw customer lists with contact emails, unredacted employee SSNs/salaries, or source code in Tier 1 or Tier 2.
- Flag any legal or corporate gap for startup counsel review before Tier 3 disclosure.

## Common failures

- **Dumping everything on Day 1:** Sharing raw legal docs and customer lists with a casual first-meeting VC.
- **Mismatched numbers:** Deck says $1.2M ARR while the P&L shows $950K without a written reconciliation (e.g., contracted vs. live ARR).
- **Locked PDF financials:** Sending a static PDF instead of a live spreadsheet model with visible formulas.

## Sources and craft

- Synthesizes Andreessen Horowitz (*The Insider's Guide to Data Rooms*), Sequoia diligence expectations, Carta corporate hygiene standards, and operator data-room playbooks.
