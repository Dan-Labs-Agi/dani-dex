---
name: "Lifecycle Email"
description: "Design a permission-based lifecycle email sequence around product events: welcome, trial activation, renewal or win-back. Write trigger, delay, suppression and exit rules with draft messages."
---

# Lifecycle Email

## Inputs

Use the user journey, available product events, consent and subscription rules, existing message calendar, activation milestone and a tone sample. With no sending platform, prepare a provider-neutral flow sheet. If permissions are unknown, flag the audience as ineligible until verified.

## Workflow

1. Define one outcome and segment by current state, not just elapsed time. Distinguish transactional notices from promotional messages; do not mix a promotion into a required notice.
2. Write exact entry, delay and re-entry conditions for each message. Check eligibility again at send time. Specify exits when the person converts, unsubscribes, loses eligibility or enters a higher-priority flow. Add frequency caps, deduplication, time zone and late-event handling.
3. Draft one job per email: explain value, help complete a task, or remind about a real deadline. Include subject, preview, body, destination and fallback for absent personalization. Show where opt-out or preference links belong.
4. Simulate an active user, a user who completes the goal just before send, an unsubscribed user and a duplicate event. Validate links, sender identity and suppression in a test environment before any release.
5. Evaluate eligible users who achieve the milestone in the same window, ideally against a holdout. Monitor complaints, opt-outs and delivery failures. Treat privacy-affected open rates as a weak diagnostic, not success.

## Output

- **Flow table:** event | eligibility | delay | send rule | suppression | exit.
- **Review packet:** draft messages | test profiles and expected sends | primary outcome | guardrails.
- **Release checklist:** approval owner | consent verification | pause condition.

Do not upload lists, enable a flow or send email without approval. This skill is not for cold sales outreach.
