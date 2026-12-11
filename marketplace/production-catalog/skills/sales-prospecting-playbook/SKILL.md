---
name: "Sales Prospecting Playbook"
description: "Build a verified B2B target list without paid lead databases: search operators for company pages and decision-makers, trigger-event mining, referral paths, and a 5-to-10-account sample calibration before scaling. Public business pages only; never guesses personal contact details."
---

# Sales Prospecting Playbook

Good outbound starts with list quality, not copy. Build small, high-fit account batches from public business evidence, verify a sample with the user before scaling, and record the source URL and date for every fact.

## When to use

- Building a fresh B2B target list when the user has no paid lead database or wants higher-precision accounts.
- Turning buyer-selection rules into named companies and public business roles.
- Mining trigger events or referral paths from won deals and redirected replies.
- Not for writing outreach messages or sending sequences. Hand the verified list to a messaging or outreach skill.

## Inputs

1. **Buyer rules.** Industry, company size, geography, the problem the offer solves, buying triggers, and disqualifiers (from Buyer Signals when available).
2. **Capacity.** Daily or weekly review volume (default: 10 to 15 qualified accounts per batch).
3. **Tool path.** Public web search and a browser tab for company websites (`/about`, `/team`, `/careers`, `/pricing`, `/blog`), job boards, and public directories. Read only.
4. **Paste path.** Existing account lists, CRM exports, or notes from the user.

## Steps

1. State the ICP filter and disqualifiers in three lines before searching.
2. Build targeted search queries across four public channels:
   - Company discovery: `"<industry>" "<size or stage>" "<region>"` on public directories, accelerator lists, and customer showcases.
   - Team and leadership pages: `site:<domain> "team" OR "about" OR "leadership"`.
   - Active hiring and budget signals: `site:<domain> "careers" OR "jobs"` and public job boards for roles tied to the problem the offer removes.
   - Tech-stack and workflow evidence: public docs, integration pages, job-post tool requirements, and visible site widgets.
3. Create the company record first: legal or trading name, domain, 1-sentence description, industry, size range, HQ region, strongest trigger event, source URL, and date read. Leave unverified fields blank.
4. Check disqualifiers immediately (wrong size, excluded industry, entrenched competitor with no switch signal, opted-out account). Drop disqualified companies with a one-line reason.
5. Identify the right role on public business pages (team page, press release, conference bio, company profile). Record full name only when a public business source states their current title; otherwise list the role only.
6. Check for warm or referral paths first: redirected contacts ("talk to X"), customers in the same vertical, or peers of closed-won buyers.
7. Run **sample calibration** before building a full list: research 5 to 10 companies with 1 to 2 public roles each and present them to the user for fit feedback ("too small", "wrong vertical", "already a customer").
8. Adjust search operators from the user's feedback, then build the approved batch capped to the user's follow-up capacity.

## Checks

- Every company fact and trigger carries a source URL and the date read.
- No guessed email patterns, no fabricated phone numbers, and no private social profiles.
- Disqualified accounts are listed with reasons so they are not researched twice.
- Batch size stays inside the user's stated review capacity (never a 1,000-row spray list).
- Sample calibration happens once at the start and whenever the ICP changes.

## Output

```
ICP filter: <industry>, <size>, <region>. Disqualifiers: <list>.
Batch type: <Sample calibration (5-10 accounts) | Approved batch (N accounts)>. Date: <date>.

Target accounts
| Company | Domain | Size & HQ | Trigger (dated) | Target role / public contact | Source URL | Status |

Search queries used
- <query> -> <yield>

Disqualified / skipped
- <company>: <reason>

Next step: Confirm whether these 5-10 accounts match your ICP before expanding the list.
```

## Approvals and stop conditions

- Never send emails, connection requests, or scrape behind a login the user did not authorize.
- Never guess or buy personal email addresses or phone numbers. Public business contact paths only.
- Stop after the 5-to-10-account sample until the user confirms targeting quality.
- Stop if the ICP is too broad to produce a specific search query; ask once for the missing filter.

## Common failures

- Building 200 rows before checking whether the first 8 match the user's real buyer.
- Listing companies without a dated reason why they fit now.
- Guessing `first.last@domain.com` and presenting it as verified.
- Treating a job title match at an unservable company as a qualified lead.
- Skipping the disqualifier list, causing the next run to re-research the same bad fits.

## Source and adaptation

Handcrafted for dani-dex, drawing on public B2B prospecting practices from Sellbird (`ethanplusai/sellbird`), Doris-Labs (`Doris-Labs/sales-skills`), and Craig Hewitt (`TheCraigHewitt/sales-skills`). Written from scratch in dani-dex house format; shares no upstream text and implies no partnership or endorsement.
