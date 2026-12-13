---
name: "Campaign Tagging Governance"
description: "Create a UTM taxonomy and audit campaign links for consistency, privacy, redirects and attribution integrity."
---

# Campaign Tagging Governance

Use the existing channel vocabulary, campaign calendar, approved domains, sample links and analytics examples. If reports are unavailable, return a naming spec and test vectors.

## Workflow

1. Map source, medium, campaign, content and term to distinct jobs. Specify casing, delimiter, allowed values, campaign owner, date or key rules and who can add a new value.
2. Audit duplicates, aliases, missing values and case differences. Keep a compatibility map for reports and preserve links already in circulation; never add tags to internal navigation that overwrites acquisition source.
3. Generate a small matrix of tagged examples. Verify destination, percent encoding, preservation through redirects and what happens if a parameter is lost. Keep identifiers and sensitive data out of query strings.
4. Test two canonical campaigns in an authorized analytics environment and check how unknown/direct traffic appears. Record the effective date and revise mapping only with an owner.

**Deliver:** taxonomy, sample links, audit log, QA and release checklist. Do not change live tracking or redirect rules without approval.
