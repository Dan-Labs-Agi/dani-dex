---
name: "Candidate Sourcing Search"
description: "Build and test Boolean and X-ray queries for a role, then report public professional evidence, search gaps, and refinements without scraping or guessing contacts."
---

# Candidate Sourcing Search

Use an approved role brief, permitted channels, geography constraints, and any opt-outs or existing pipeline exclusions from an authorized source. If search tools are unavailable, return a query set and a manual test plan. Do not claim to have seen results.

## Steps

1. Build term groups for title variants, adjacent roles, skills, and work artifacts. Use one required capability per search concept. Do not search for demographic proxies, private life details, or personal contact data.
2. Start with three searches: title-led, skill-led, and adjacent background. In a platform that supports Boolean operators, try `("support engineer" OR "customer engineer") AND (debugging OR troubleshooting)`. For public web X-ray, try `site:linkedin.com/in/ "support engineer" troubleshooting -jobs`. Check how the chosen search handles operators; do not paste a platform query into another tool unchanged.
3. Manually review a small sample of visible results per query. Record reviewed count, plausible matches, common noise, and one change to test. If the title query is too narrow, expand to role artifacts before dropping a real requirement. Do not treat search counts or absence from an index as evidence about the talent pool.
4. For plausible profiles, record a professional URL, date seen, the work evidence, and what is not known. Deduplicate and flag existing outreach or opt-outs before handoff. Do not score people from sparse profiles or reject them by inference.

## Output

Deliver a query log (channel, query, sample counts, noise, next test) and a review queue (reference, evidence, gap, source date). Keep candidate data in an approved access-controlled location, not a shared table. Do not scrape, bypass access limits, find private contact details, or message anyone.

## Source and adaptation

Original instructions informed by Greenhouse's sourcing guidance and the Boolean and X-ray search guide.
