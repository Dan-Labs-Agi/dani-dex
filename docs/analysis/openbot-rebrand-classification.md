> Analysis only. Nothing in this document has been applied: no rename, no branch, no pull request that changes
> code. It is the classification produced in the session named below, kept so the work does not have to be redone
> and so the numbers can be checked. The file beside it, `openbot-rebrand-classification.tsv`, holds the
> per-occurrence verdicts.

# OpenBot branding removal: full classification

Session: "Remove OpenBot branding with rebrand script", id 51b6212eba314117a20bd452edcd5ee9.
Read 2027-01-02 07:43 IST. This replaces the earlier EXCERPT file, which was captured from a mistyped session
URL (30 characters instead of 32) and is discarded. The session was never gone.

State: on hold. Nothing pushed, no PR. Waiting for the other four branches to merge and main to be green.

## The classification, as Devin posted it

All 3,115 uncovered occurrences are classified: 1,481 get renamed and 1,634 stay. After the real run, about 7,200
of the 15,635 on main would remain, all as listed exceptions.

Renamed (1,481)

| What | Count |
| --- | ---: |
| Env vars used only inside the repo and its workflows (367 already in my local trial) | 522 |
| Env vars that users or servers set: the app reads the new name first and still accepts the old one | 456 |
| Translation keys, tests, fixtures and other internal names (265 already in the trial) | 472 |
| Development state folder | 31 |

Kept (1,634)

| What and why | Count |
| --- | ---: |
| The value `openbot` in saved settings, workflows, the catalog and messages between app versions | 654 |
| Server and container names on installed machines | 293 |
| Stripe metadata and price keys in live billing | 208 |
| Env vars in files on installed servers, which our commit can't change | 195 |
| Signal server metrics and nginx names | 115 |
| Saved data: storage keys, database names, cookies | 69 |
| Accounts and addresses on other services | 27 |
| Old names needed to upgrade from released apps, including 7 env vars | 26 |
| Names fixed by the pinned remote desktop build, including 3 env vars | 17 |
| Live website paths, DNS records and cache keys | 12 |
| Phone notification sounds | 11 |
| GitHub Actions secret `OPENBOT_GITHUB_APP_PRIVATE_KEY`; the repo owner must add a new one first | 4 |
| The brand check itself | 3 |

Devin's own caveat: the attached file lists every occurrence not yet in the trial, with its verdict and reason. They
were sorted by rules and sampled, so a few may move during the real run. The old-name fallback is not built yet and is
a small behaviour change.

## Dry-run numbers from earlier in the same session

- main (fd275dad) has 15,635 occurrences in 3,123 files, plus 183 file paths carrying the name.
- The script as it stands would leave 8,564.
- Script renames now: 7,071.
- By area: mobile 9,389, scripts 1,441, src 1,260, everything else 3,545.
- Script bugs found in the trial: it broke two upgrade tests and the phone app's lint. Both fixed locally, which
  leaves 8,060. Typecheck, lint and all 3,021 desktop tests pass. E2E scripts not run, app not launched, phone app
  not built natively.
- Decision recorded: app ID, saved data, host and server names, protocol, other-site accounts and billing records
  stay as listed exceptions, each with its reason, because Prompt 5 point 3 allows leaving an external contract and
  stating why. The app ID and saved data would need a migration, and a rename would cost existing users updates or
  data.

## Script

No rebrand script file was produced or attached. Devin used the script that already exists in the repo, the one with
the keep-list, and reported fixing two of its rules in a local trial commit. The only file artefact is the TSV below.

## Files

- uncovered-classified.tsv: 2,483 data rows. 1,634 KEEP, 456 RENAME+FALLBACK, 393 RENAME. Columns: verdict, reason,
  file, line, name, code.
