---
name: sales-email-deliverability
description: Plan and audit B2B outbound email deliverability including secondary domains, SPF/DKIM/DMARC setup, warmup ramps, sending caps, and inbox placement recovery.
---

# Sales Email Deliverability

Use this skill to design outbound sending infrastructure, audit DNS records and bounce metrics, and diagnose inbox placement drops before scaling cold email volume. It works from DNS outputs, sending-tool metrics, and campaign stats and never modifies DNS or sends mail without explicit human approval.

## Non-Negotiable Rules

- **Never send cold outbound from your primary corporate domain.** Isolate cold outreach on lookalike secondary domains (for example, `getacme.com` or `tryacme.com`) that redirect web visitors to the main domain.
- **Compliance protects deliverability.** Missing opt-outs, deceptive subjects, and unverified lists burn domains faster than any technical misconfiguration.

## Infrastructure Checklist

### 1. DNS Authentication (Every Sending Domain)
Verify all four records before warmup begins:
- **SPF**: single `v=spf1` record authorizing only the active mail provider; stay under the 10-DNS-lookup limit.
- **DKIM**: 2048-bit key enabled and verified in the mail provider.
- **DMARC**: start at `v=DMARC1; p=none; rua=mailto:...`, then tighten to `p=quarantine` or `p=reject` once reports confirm alignment.
- **Custom Tracking Domain (or disable open/click tracking)**: for plain-text cold email, disable open pixels and link tracking entirely to maximize primary-inbox placement.

### 2. Inbox Sizing and Warmup Ramp
- Keep 2 to 3 mailboxes per secondary domain (never 10+ on one domain).
- Warm up every new mailbox for 14 to 28 days before cold sending.
- Ramp cold volume gradually:
  - Week 1: 10 to 15 cold emails/mailbox/day
  - Week 2: 20 to 25 cold emails/mailbox/day
  - Steady state ceiling: 30 to 40 cold emails/mailbox/day (including follow-ups)

### 3. List Hygiene and Sending Health Thresholds
Require email verification before every campaign launch. Pause immediately if any threshold trips:
| Metric | Healthy | Warning | Hard Stop |
| --- | --- | --- | --- |
| Hard bounce rate | < 1.0% | 1.0% to 2.0% | > 2.0% |
| Spam complaint rate | < 0.05% | 0.05% to 0.1% | > 0.1% |
| Reply rate (targeted) | > 4.0% | 1.5% to 4.0% | < 1.0% (audit targeting + placement) |

### 4. Triage When Placement Drops
Run checks in order:
1. Check Postmaster Tools and blacklist status (Spamhaus, Barracuda, SURBL).
2. Inspect recent bounce codes (550 user unknown vs. 550 spam policy block).
3. Strip links, images, HTML templates, and spam-trigger phrases; return to plain text.
4. Cut daily volume by 50% for 7 to 14 days on affected mailboxes or retire burned domains cleanly.

## Output Format

1. Domain and Mailbox Capacity Plan (calculated from target monthly outreach volume)
2. DNS Verification Checklist (SPF, DKIM, DMARC, tracking)
3. 4-Week Warmup and Ramp Schedule
4. Diagnostic Findings and Recovery Plan (when auditing an existing setup)

*Written from scratch as an original Dani Dex skill; implies no partnership or endorsement.*
