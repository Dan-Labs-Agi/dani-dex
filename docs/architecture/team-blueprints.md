# Team blueprints

A blueprint is one JSON file in `marketplace/team-blueprints/` that describes a whole team: who is on it, which
catalog skills each member gets, the shared channel, who hands work to whom, and what needs the user's yes.
It extends the starter teams in `packages/contracts/src/team-templates.ts`, which carry members only.

Format: `packages/contracts/src/team-blueprint.ts`. Checks and install: `src/backend/team/team-blueprint.ts`.

## Rules the validator enforces
- Every skill slug exists in `marketplace/production-catalog`.
- No API keys, emails, phone numbers or money amounts anywhere. Personal values are `{{input}}` placeholders
  declared in `inputs` and filled at install time.
- Provenance and at least one guardrail are required. A blueprint says what was proven, or says "unproven".
- Handoffs go between known, different agents. The channel lead is a known agent.

## Install order
Create each agent, install its skills, create the channel with the lead, post the first brief.
If a step fails, the error lists what was already created. Nothing leaves the team without the user's yes.

## Status
A blueprint is unproven until a real run spawns it and the channel completes one handoff.
