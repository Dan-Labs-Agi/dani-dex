---
name: revops-crm-architecture-and-stages
description: Design clean B2B CRM pipelines with buyer-verifiable stage-exit criteria, lead lifecycle definitions, minimal required deal fields, and automated hygiene rules.
---

# RevOps CRM Architecture and Stages

Use this skill to design or clean up a B2B CRM pipeline (HubSpot, Salesforce, Attio, Pipedrive, or spreadsheet tracker) so leadership gets trustworthy reporting without burying reps in busywork. It produces schema specs, stage definitions, and hygiene rules from supplied sales process notes.

## Core Principles

- **Every stage exit must be a verifiable buyer action.** Replace fuzzy seller milestones ("Demo Given", "Proposal Sent") with concrete buyer confirmations ("Buyer verified pain and booked technical review with IT").
- **Require only the fields you actually report on.** If a required field is not used in forecasting, routing, or win/loss analysis, delete it — bloated forms cause garbage data.
- **Keep one canonical lead-to-cash lifecycle.** Eliminate duplicate statuses and overlapping MQL/SQL/SAL definitions across marketing and sales.

## 1. Standard Lead Lifecycle Definitions

| Stage | Objective Entry Criterion | SLA / Owner |
| --- | --- | --- |
| Lead | Known contact or target account entered system | Automated / Marketing |
| MQL / PQL | ICP match + verified high-intent action (demo request, pricing ask, key product milestone) | Route to Sales within 5 min |
| SAL | Rep accepted lead and verified basic fit (no hard disqualifiers) | First discovery within 5 business days |
| SQL / Opportunity | Qualified need, verified stakeholder, and active evaluation agreed | Enters Stage 1 Pipeline |
| Recycled / Nurture | Good ICP, bad timing -> return to trigger watch with re-entry date | Marketing / Outbound |
| Disqualified | Hard disqualifier (wrong stack, out of ICP, opted out) with mandatory reason | Suppressed / Closed |

## 2. Clean 6-Stage B2B Deal Pipeline

1. **Stage 1 — Discovery**: first qualified meeting completed; buyer confirmed active problem worth exploring.
2. **Stage 2 — Scope & Validation**: buyer confirmed success criteria, key workflows, and technical fit.
3. **Stage 3 — Business Case & Champion**: quantified impact aligned; active champion and Economic Buyer identified.
4. **Stage 4 — Proposal & Mutual Plan**: commercial options reviewed live; Mutual Action Plan agreed with target go-live.
5. **Stage 5 — Legal, Security & Procurement**: MSA/DPA/security review actively underway; verbal commercial alignment confirmed.
6. **Closed Won / Closed Lost**: signed contract received OR mandatory structured loss reason + competitor captured.

## 3. Minimal Required Deal Fields (Max 10)

1. Amount (ARR)
2. Close Date (with push counter)
3. Next Step + Next Step Date (never blank on open deals)
4. Primary Contact + Economic Buyer (2 distinct contacts above $15k ACV)
5. Lead Source (Inbound / Outbound / Referral / Partner / Expansion)
6. Competitor / Status Quo
7. Quantified Pain / Metric (1 sentence)
8. Forecast Category (Commit / Best Case / Pipeline / Omit)
9. Closed-Lost Reason (structured picklist, required on loss)
10. Deal Type (New Business / Expansion / Renewal)

## 4. Weekly Hygiene Rules

- Auto-flag any open deal with a past Close Date, blank Next Step Date, or 14+ days with zero activity.
- Lock Closed Won amounts and Closed Lost reasons from silent edits after 7 days.

## Output Format

1. Tailored Lead Lifecycle and SLA Table
2. Stage-by-Stage Pipeline Definition with Buyer-Verifiable Exit Criteria
3. Minimal CRM Field Schema and Required Picklists
4. Weekly Hygiene Audit Rules and Cleanup Plan

*Written from scratch as an original Dani Dex skill; implies no partnership or endorsement.*
