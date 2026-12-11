# Gmail first profile

The first thing a new agent says is a greeting with nothing behind it. This reads the person's mailbox
once, keeps the facts that the mail actually supports, and turns three or four of them into the agent's
opening message.

It is a third source on the context-import path, not a new subsystem: the ChatGPT/Claude import
(`packages/contracts/src/context-import-prompt.ts`) asks another assistant for facts in a fixed line
format and validates every line before it becomes a memory. Gmail does the same thing with the mailbox
as the source, except the app reads it directly instead of asking the person to paste an answer.

## The chain

```
mailbox -> digest -> facts -> profile lines -> opening message
                        |            |
                        |            +-- every line names the facts it uses: [f2,f5]
                        +-- every fact names the messages it came from: m12,m31
```

Nothing can be invented and survive:

- a fact that cites a message the digest does not have is dropped (`parseMailboxFacts`);
- a fact with a link, a credential or a card number is dropped, and the same redaction the paste
  import uses runs over every line;
- a profile line that names a fact that does not exist is dropped (`parseProfileLines`);
- a profile line over 140 characters is dropped rather than trimmed. The cap is a hard drop, not a
  shortening: a long line vanishes from the profile, it does not come back shorter. The prompt states
  the limit twice and the first real run still produced a 175-character line that disappeared;
- if no line survives there is no profile and no message. A mailbox with nothing durable in it
  produces silence, which is the honest result.

`buildGmailProfile` keeps the whole chain: profile line -> fact -> message id. The review screen and
the logs can open the mail behind any line.

## The extraction schema

Facts (`GMAIL_FACTS_PROMPT`), one per line:

```
- <kind> | <one sentence, at most 200 characters> | <evidence>
```

`kind` is `identity`, `person`, `work` or `chasing`. `evidence` is one or more digest message numbers
(`m12` or `m12,m31`). At most 24 facts, strongest first, and `NONE` when the mailbox says nothing
durable. The prompt excludes newsletters, receipts and notifications, forbids guessing, and forbids
secrets, links, health details and home addresses.

Profile (`GMAIL_PROFILE_PROMPT`), three or four lines:

```
- <one short sentence to the person, at most 140 characters> [f1,f4]
```

The numbers are the facts the sentence rests on. The prompt forbids adding a detail to make a line
read better, and forbids flattery or summarising the mailbox.

## What a person who will not grant gmail.readonly still gets

This is the block to put next to the permission decision, because it is what the first customer who
reads Google's consent screen will ask.

- **What it does.** They export their own mailbox from Google Takeout (Mail only, "Export once",
  `.mbox` format) and drop the file on the import screen. The app reads it locally with
  `src/backend/gmail/mbox.ts`, builds the same digest, runs the same extraction and produces the same
  profile. No Google permission, no consent screen, no token, and nothing leaves the machine.
- **What they have to do.** Request the export in Takeout, wait for Google's email (usually hours, can
  be a day), download a zip that is often several GB, unzip it, find the `.mbox`, and drop it in. Three
  to ten minutes of work spread over hours, with a wait in the middle.
- **How it feels next to the scope path.** The scope path is one tap at sign-in and the profile exists
  before they have said anything; it also keeps the profile current as mail arrives. Takeout is a
  snapshot, it is stale the moment it is taken, and nobody finishes it inside an onboarding flow. It
  is the honest fallback for someone who will not hand over mailbox access, not the default.

## What runs where

| Piece | File | What it does |
| --- | --- | --- |
| Schema, prompts, parsers, opening message | `packages/contracts/src/gmail-profile.ts` | Pure. No imports, so it is testable and safe to use in the renderer. |
| Mailbox -> digest | `src/backend/gmail/mailbox-digest.ts` | Deterministic. Strips quotes, signatures and HTML, drops bulk mail, ranks the people they actually correspond with, numbers every message. |
| Gmail API read | `src/backend/gmail/gmail-read.ts` | Read-only, injected `fetch`, paged and capped, retries 429/5xx, refuses to continue on 401/403. |
| Takeout `.mbox` read | `src/backend/gmail/mbox.ts` | The same messages without OAuth, for people who export their mailbox instead of granting a scope. |
| Extraction | `src/backend/gmail/profile-service.ts` | Two one-shot model calls with no tools, validation between them, `status` of `ready`, `empty` or `failed`. |
| One-time run | `src/backend/gmail/first-profile-run.ts` | Refuses a second read, saves the lines as memories, posts the opening message, and drops the greeting (keeping the facts) when the person has already spoken. |
| Opening message | `packages/contracts/src/agent-welcome.ts` | `agentWelcomeMessage({ profile })` makes the agent say the reviewed lines back word for word and ask what is wrong. |
| CLI | `scripts/gmail-profile.ts` | `--prepare` writes the digest and prompts; `--answers` runs the same pipeline and prints the profile. |

### Why bulk mail is dropped by label and not by sender

The digest drops bulk mail by Gmail's own category labels (`CATEGORY_PROMOTIONS`, `CATEGORY_UPDATES`,
`CATEGORY_FORUMS`) and by an unsubscribe or browser-view footer, never by who the sender is. On a real
mailbox that moved the drop from 59 messages to 95, kept a supplier's `sales@` reply that an
address-based filter had thrown away, and lost Handshake, Internshala, Cashfree, TopResume and the rest
of the job boards. A sender list only filters the senders you happened to look at; the label test is the
one that keeps working on the next person's mailbox. If you touch this filter, keep the label test and
the footer test, and add a case to `mailbox-digest.test.ts` rather than another address.

## Wiring, and what is not wired yet

The engine is complete and tested. Two seams remain before a person sees it in the app, and neither is
in this branch:

1. **A token with `GMAIL_READ_SCOPE`.** The app signs in with Google using `openid email profile`
   (`apps/dani-account/src/index.ts`). Reading a mailbox needs
   `https://www.googleapis.com/auth/gmail.readonly`, which Google classifies as a restricted scope:
   it works for the app's own test users while the OAuth client is in testing, and needs Google
   verification before any outside user can grant it. Until then the Takeout `.mbox` path
   (`readMbox`) is the route that works for everyone, with no scope and no consent screen.
2. **Passing the finished profile into the first agent.** `createAgentInitialMessage`
   (`packages/ui/src/features/agents/agent-initial-message.ts`) already builds the hidden setup
   message from `agentWelcomeMessage`. It needs one extra input: the profile lines. They have to be
   read where the agent is created, which is one new IPC read on an existing pattern
   (`agent:list-memories` is the closest one), or a pending-profile row written by the extraction and
   consumed at creation.

Neither is done here on purpose: this branch was written on a box without the workspace install, so
anything touching Electron IPC or the provider layer would have been unverified type-level guesswork
in a file the whole app depends on.

## Evidence from a real mailbox

`scripts/gmail-profile.ts` was run against a real connected mailbox (200 messages, three days of mail
at the time of the run, 141 usable after bulk filtering, 104 in the digest). Both model answers were
written by hand in the exact prompt format, which also shows the format is followable. The profile it
produced is in the report, not in this repository: the repository is public and the profile is a real
person's mail.

What it got wrong on that run is in the report too. The short version: a three-day window produces
"what you are chasing this week", not "who you are"; the bulk filter misses product and job
notifications from custom domains, so a job-board newsletter can support a fact; and there is no such
thing as a KPI in a mailbox, so a prompt that asks for one will get an invented one.
