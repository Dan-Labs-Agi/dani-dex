---
name: am-escalation-and-crisis-response
description: Manage high-stakes B2B customer escalations (outages, missed SLAs, executive complaints) with calm first-hour acknowledgments, blameless RCAs, and trust-rebuild plans.
---

# Customer Escalation and Crisis Response

Use this skill when a B2B customer escalates a production outage, data issue, missed SLA, or executive complaint. It drafts internal triage briefs and customer communications from verified incident facts and requires explicit human approval before sending any external message.

## Core Principles

- **Own the impact without defensiveness or blame.** Never argue over edge-case blame, point fingers at third-party vendors, or minimize the customer's disruption.
- **Communicate verified facts only.** Never speculate on root cause before engineering confirms it, and never promise a fix ETA that engineering has not signed off on.
- **Set a predictable update cadence.** Silence during an escalation destroys more trust than the bug itself. Commit to exact update timestamps (e.g. "Next update at 2:00 PM ET even if status is unchanged").

## Four-Stage Escalation Playbook

### Stage 1: First-Hour Acknowledgment (Under 120 Words)
1. Acknowledge the exact issue and its impact on their team directly.
2. Confirm who owns it internally (named engineering + account owner) and severity level.
3. State any immediate verified workaround.
4. Give the exact timestamp of the next update.

### Stage 2: Active Incident Updates
Keep every update to 4 short lines:
- **Current status**: Investigating / Identified / Mitigating / Resolved.
- **What changed since last update**: verified action taken.
- **Workaround / customer action needed**: if any.
- **Next update time**: exact time and timezone.

### Stage 3: Customer-Facing Blameless RCA (Within 48 Hours of Resolution)
1. **Executive Summary**: what happened, exact start/end window, and scope of impact.
2. **Root Cause**: plain-English explanation verified by engineering (no jargon deflection).
3. **Immediate Fix**: what restored service and confirmed data integrity.
4. **Preventive Actions**: 2 to 4 concrete engineering/process fixes with target dates and owners.
5. **Commercial / SLA Remediation (if applicable)**: SLA credit or goodwill gesture marked `[REQUIRES LEADERSHIP APPROVAL]`.

### Stage 4: Trust-Rebuild Check-In (Day +14)
Schedule a 15-minute executive follow-up two weeks later to confirm every preventive action shipped on time and sentiment has recovered.

## Output Format

1. Internal Severity & Escalation Brief (Account, ARR, Impact, Confirmed Facts, Open Unknowns)
2. First-Hour Customer Acknowledgment Draft
3. Customer-Facing Blameless RCA Draft (when incident details are resolved)
4. 14-Day Trust-Rebuild Follow-Up Plan

*Written from scratch as an original Dani Dex skill; implies no partnership or endorsement.*
