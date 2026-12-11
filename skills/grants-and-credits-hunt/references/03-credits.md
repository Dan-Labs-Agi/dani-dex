# Credits

Credits are the lane where an agent can finish the work alone. They are also the lane where most of
the value leaks away after approval. Four shapes, four failure modes.

## Shape 1: a code

A promo code, a coupon, a discount that applies at checkout.

- Apply it in the account that will use the credit, not in a second account.
- Check what it applies to before you apply it: a plan, a seat count, a product line, a period.
- If the code fails, capture the exact error and the checkout total. A code that turns a free plan
  into a payment is a failure, not a success.
- If the code demands a card and a charge, stop. That is a money decision.

Seen: an approved credit worth a five-figure sum where the code failed at checkout and the page
demanded a four-figure local-currency payment instead. Nothing was charged, and the approval was
worth zero until the vendor fixed the code.

## Shape 2: a redemption

An award in a portal that must be claimed before it becomes balance.

- Redeem in the same session you find it. Awards expire quietly.
- After redeeming, find the balance. A redemption page with no balance is not proof.
- Record: amount, currency, product coverage, expiry, account, screenshot of the balance.

Seen: several approved awards that were never redeemed, and others that sat unredeemed for weeks
while the team assumed they were available.

## Shape 3: a gated credit

Approval, then onboarding, then activation, then a balance. Four steps, four places to stop.

- An approval email is step one. It is not a balance.
- Onboarding forms often ask for company details the founder must confirm.
- Activation often requires a card, a billing account, or a phone verification.
- Some programmes gate the credit behind a paid plan or a minimum spend. Read the terms before
  activation.

Seen: a plan with generous monthly credits where the dashboard showed a paid renewal and no free
months, so the "free" period was invisible and the renewal date became the real deadline.

## Shape 4: a billing question

The credit exists but the invoice still charges, or the credit covers less than assumed.

- Read the coverage line: which products, which regions, which instance types.
- Check the exclusions. Compute credit that excludes GPUs is not GPU credit. Storage credit is not
  compute credit. A hosted model API is not the same as a virtual machine.
- Ask the vendor one specific question in writing: "Does this credit cover X, in region Y, for
  account Z?" Keep the answer.
- If the answer is no, the credit is not for this use. Say so, and stop planning around it.

Seen: a compute credit confirmed as CPU-only after a GPU workload was planned on it, and a second
provider whose credit excluded GPU instances and private cloud while covering a hosted model API.

## Activation checklist

- [ ] Credit redeemed, not just approved.
- [ ] Balance visible, with a screenshot.
- [ ] Expiry date recorded, with a reminder before it.
- [ ] Coverage confirmed in writing: product, region, instance type.
- [ ] Overage switched off, or a spend cap set.
- [ ] Renewal date and price recorded, with a cancellation reminder before the first paid renewal.
- [ ] Card on file noted, and which card.
- [ ] The account, mailbox and login recorded in the log, not in the message thread.
- [ ] One line on what the credit will actually be spent on.

## The distinction that matters

| Stage | What it proves | What it does not prove |
| --- | --- | --- |
| Approved | The vendor said yes | That anything is usable |
| Redeemed | The award is claimed | That a balance exists |
| Balance visible | Credit is in the account | That it covers the intended product |
| Used | Money was saved | That the credit will last |

Report the stage, never the promise. "Approved, not redeemed" and "redeemed, balance not visible"
are different sentences and both are useful.
