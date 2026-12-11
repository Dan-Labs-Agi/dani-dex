# Where applications die

Of 112 rows for one company in the submission log, 24 have no application behind them. Each one has
a reason in the receipt column. Those reasons are the most useful data in the file, because they
repeat.

Sort every dead row into one of these nine causes. The fix is different for each.

## 1. Registered, no artifact submitted

A hackathon or competition where the registration completed and the project, repo or video never
went in. Three rows in the log: a hardware vendor's hackathon, a developer-tools hackathon, and a
wearables hackathon. All three registered through GitHub or a portal. None submitted a build.

**Why it happens.** Registration is a form and feels like progress. The artifact needs work, and the
work is not scheduled.

**Fix.** A registration is a lead. Open a row with the build as the next action and the deadline as
the trigger. If the build will not exist before the deadline, do not register.

## 2. Held on a founder answer

The form stopped on a question only the founder can answer, and the row sat there.

- A verification code sent to his phone (one voice provider).
- A funding-amount question at question 9 of 17 (one model vendor).
- An incorporation number and a government registration that the company does not have (one national
  programme).

**Why it happens.** The question arrives in the middle of the form, and the form is abandoned instead
of parked.

**Fix.** When a founder question blocks a form, save the draft, write the exact question and the
answer format into the log, and put it in the next batched ask. A blocked form is one line in a
message, not a lost application.

## 3. Human-written text required

Two funders state in their rules that the letter must be written by the applicant. Both rows are
`no-application` with that reason recorded, and both were left alone rather than filled with machine
text.

**Why it happens.** The programme's terms forbid the only thing an agent can produce.

**Fix.** Treat it as a founder task with a deadline, and hand him a page of facts, not a draft in his
voice. If he will not write it, close the row and say so. Do not submit machine-written text where
the rules forbid it; the downside is a permanent ban, not a rejection.

## 4. Scope mismatch found late

The programme funds a different field, or a different kind of organisation.

- A rapid-grant fund that pays only for AI safety or biosecurity work.
- A donor-advised fund that pays through a US charitable channel the company is not part of.
- Two national programmes that require local incorporation and a government registration number.

**Why it happens.** The headline was read, the eligibility text was not.

**Fix.** Read the eligibility text before the headline enters the list. Gate 2 in
[01-qualify.md](01-qualify.md) exists for this.

## 5. Held on a spend question

A programme where the credit is real but the plan behind it charges money. One row: held, because the
spend was never approved.

**Fix.** Send the spend question to the founder with the number, the renewal date and the default.
`Reply "card ok" or "skip"`. Until it is answered, the row is `blocked-founder`, not `filed`.

## 6. Window closed or benefit retired

- A fellowship whose application window opens in a later month.
- A programme routed to another lane and closed for now.
- A vendor benefit that was retired with no replacement.

**Fix.** Keep the row, set the date, and let it come back on its own. Do not delete it; the reason is
the memory.

## 7. Drafted, never sent

A complete draft with no submission. One row in the log.

**Why it happens.** Drafting feels like the work, and sending needs a decision.

**Fix.** A draft is not a deliverable. Either send it in the same session or put the send decision in
the batched ask.

## 8. No real route

- An application that redirects to a careers portal.
- A vendor programme with no form, no address and no status.
- A free tier mistaken for a programme.

**Fix.** No confirmation route means no application. Record the lead, and stop.

## 9. Deadline passed while blocked

A complete draft that could not be filed because a company document was missing, and the deadline
went by.

**Fix.** Work backwards from the deadline. If a blocker needs a document the company does not have,
the row closes on the day you learn it, not on the deadline day.

## The two rows that are worse than a dead row

A filed application with a defect cannot be corrected later.

- One row was submitted with placeholder figures in the money fields.
- One row was submitted with a work plan the founder had not approved.

Both are live applications that may be read as the company's real numbers or real commitments. If
this happens, send a correction in the same week, name the field, give the true value, and log the
correction. Do not let a placeholder become the record.

## The check that prevents most of them

Before you close a session, list every row in a state other than `filed`, `approved`, `rejected` or
`expired`. Each one needs a next action and an owner: agent or founder. A row with no next action is
a row that will die quietly.
