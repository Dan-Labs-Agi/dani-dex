# dani-dex team launch catalog

Version v27 adds 12 post-sale revenue, Customer Success, Account Management, and RevOps Skills (sales-to-CS handoff, 30/60/90 onboarding, account health scoring, executive EBR/QBR, churn prevention and save plans, customer advocacy and case studies, strategic account planning, expansion and cross-sell, customer escalations, CRM pipeline architecture, territory/quota/comp, and win-loss/funnel audits), bringing the full B2B revenue suite to 40 handcrafted Skills. Version v21 expands the B2B sales suite with 16 more handcrafted Skills (sales knowledge base setup, competitive battlecards, cold calling, email deliverability, inbound speed-to-lead, post-call executive follow-up, champion enablement, proposals and SOWs, ROI business cases, enterprise procurement and RFPs, pipeline review and forecasting, call coaching audits, closed-lost revival, founder-led sales, referrals and warm intros, and renewals/expansion), bringing the end-to-end founder sales suite to 28 Skills. Version v11 adds 12 handcrafted B2B sales Skills (prospecting, signal hooks, BANT/MEDDPICC qualification, account navigation, cold email sequences, LinkedIn outreach, startup selling, offer and closing, objection handling, discovery calls, demos, and deal negotiation/MAP) to the catalog. Version v8 added seven GTM Skills to the v7 set of 103 Skills and 28 Agents: market research, buyer selection, evidence-backed messaging, test design, and three outreach plays. The `pstack` Skill installs 58 skills `pstack-<name>` with it. Four Skills and four Agents are featured on first publication. All entries show the public dani-dex logo as their creator badge, use the publisher **dani-dex**, and start with zero installs. An Agent's `routines` in `catalog.json` use the Marketplace routine shape, and the build checks them as the account service does. The schedules use the installer's timezone.

Each Agent has one job and a named result, in its title. Its instructions name two input paths (a tool such as the browser, an installed plugin or the repository; else pasted or uploaded material), one approval gate, the evidence each claim needs, a fixed rubric for judgment work, and the adjacent work that belongs to another Agent. Agents with a routine install it active. A routine first reads its saved setup. With no setup, the first run sends one short setup request and later runs stay quiet; a run with nothing new calls `routine_no_update` and sends no message. The two healthchecks of Dr. Eggbot and of dr eggbot v2 still install paused. State that an Agent keeps, such as a saved site address or a care log, goes in a shared data table named for what it holds, on the user's computer.

The Skills work from supplied material and available tools; they do not assume a connected inbox, CRM, ad account, or phone service. The `pstack` Skill is the exception: it is the upstream text, unchanged in substance, and some of its skills use MCP servers, connectors or web links when the agent has them.

## Review locally

```sh
bun run api:migrate:local
bun run marketplace:seed:local
bun run dev --isolated
```

Reuse the dev app if it is already running. Open Marketplace and search **dani-dex** in Skills or Agents. Local seeding adds approved catalog records to this worktree's local account database and bundles to its local preview bucket. It does not reset the Electron profile, erase other listings, or create local Agents. Install an Agent from Marketplace to use it.

## Prepare and publish

```sh
bun run marketplace:build
bun run marketplace:publish:production
```

The build writes deterministic ZIP bundles, one SVG icon per Skill, manifests, notices, and checksums to `out/marketplace-production/v7`. A Skill icon is the artwork of its category, so a listing reads as a set; the mark uses paths, not emoji, because a reader's computer may not carry the font. The publish command without flags is an offline dry run. Review the catalog and ensure the account database has migrations through `0019_marketplace_presentation.sql` before production publication.

To publish after review, authenticate Wrangler for the production account and provide `SKILLS_ADMIN_TOKEN` through the environment, then run:

```sh
bun run marketplace:publish:production -- --apply --confirm-production
```

Publish before the release that announces the change. `bun run release:preflight` builds the catalog and stops when the live Marketplace misses an entry, lists a retired Agent, or has an older version of an entry.

The publisher verifies the production admin credential before writing, uploads immutable bundle and icon keys, then inserts approved Skills and Agents with their exact skill-version dependencies. It does not go through community submission limits or pending review. `--local --apply` targets only local storage; mixing local and production flags is rejected.

## Repeating and updating

Stable IDs prevent duplicate listings. Repeating the same version preserves install counts and any existing Featured choice. A seed for an older version cannot move an approved listing back from a newer version. Existing bundle versions remain available to installed Agents.

After a version has been seeded or published, increase `catalogVersion` before changing its content. Content hashes are part of immutable version IDs; changing content while reusing a numeric version intentionally fails the database uniqueness constraint. Each Agent snapshot pins its Skill versions. Existing local installations update only through the normal Marketplace update action.

## Retiring an Agent

Move the slug from `agents` to `retired.agents` in `catalog.json` and increase `catalogVersion`. The build fails when a slug is in both lists. The publisher sets the listing's approved version to none and clears Featured, so Marketplace no longer shows it and offers no update for it. Its versions and bundles stay, and installed copies keep working as local Agents. To list the slug again, move it back to `agents`; the next publication approves its new version. The publisher sets Featured only when it creates a listing, so set Featured again with `PATCH /v1/marketplace/agents/admin/featured/<id>`.

v4 retires `product-design-lead`, `communications-partner`, `meeting-assistant`, `account-research-partner`, `outreach-writer` and `operations-planner`. Their jobs moved to Design Critic and Prototype Builder, Copy Editor, Chief of Staff, Prospect Researcher, and Ops Digest. The other v3 Agents keep their slugs with a new name, so their installs get the normal update offer.

Do not use the separate `skills:seed`, `agents:seed`, or `dev:seed` demo scripts to populate production. They serve development fixtures, not this launch catalog.

## Agents

| Agent | Slug | Category | Result | Skills | Routines |
| --- | --- | --- | --- | --- | --- |
| Change Reviewer ★ | `code-review-partner` | coding | Bugs that will break, with trigger and fix — before you merge | `change-review`, `secure-code-guidance` | — |
| Bug Fixer | `debugging-partner` | coding | From a bug report to a fix that is proven on the original failure | `bug-triage`, `change-review` | — |
| Security Reviewer | `application-security-reviewer` | coding | Security risks ranked by impact, each with code evidence and a fix | `secure-code-guidance`, `repository-threat-model` | — |
| QA Tester | `qa-tester` | coding | Pass or fail for a release, with screenshots and repro steps | `acceptance-check`, `bug-triage` | weekdays 09:00 |
| PR Shepherd | `pr-shepherd` | coding | Open pull requests kept moving to green; you only decide what to merge | `pr-follow-up`, `change-review` | weekdays 10:00; weekdays 15:00 |
| Skill Smith | `skill-smith` | automation | An API or a repeated task turned into a tested dani-dex skill | `api-skill-builder` | — |
| Scope Writer ★ | `project-partner` | productivity | A dated scope with what is in, what is out and how done is measured; work waits for your approval | `project-plan`, `decision-quality-check` | — |
| Prototype Builder | `prototype-builder` | design | A clickable prototype of your idea, with click-path screenshots and a short video; published only when you say | `prototype-build`, `distinctive-frontend-design` | — |
| Launch Coordinator ★ | `launch-coordinator` | productivity | Release notes from merged work and a launch checklist with owners and checks, kept as a draft | `launch-notes`, `project-plan` | — |
| Design Critic | `design-critic` | design | Ranked, concrete fixes for a screen from a screenshot, a live page or a Figma frame; never edits your files | `interface-critique` | — |
| Accessibility Desk | `accessibility-desk` | design | Copyable alt text for your images and a page audit with WCAG 2.2 criteria and evidence for each finding | `alt-text`, `accessibility-audit` | — |
| Handoff Spec Writer | `handoff-spec-writer` | design | A build spec from a design frame, with components, tokens, states and every value that drifts from the system | `build-spec`, `interface-critique` | — |
| Copy Editor | `copy-editor` | documents | Your draft in your own voice, with a change log that gives the reason for each edit | `voice-edit` | — |
| Search Content Planner | `search-content-planner` | documents | Writer-ready briefs for search results and AI answers, from your keywords or Search Console | `search-content-brief`, `competitor-comparison` | — |
| Campaign Analyst | `campaign-analyst` | data-analytics | What drove the change in your campaign results, and the next 1 to 3 experiments to run | `campaign-analysis`, `data-quality-review` | Mondays 09:00 |
| Prospect Researcher | `prospect-researcher` | research | Companies that match your ideal customer, with evidence and a first message to each; nothing sends | `account-brief`, `outreach-draft`, `evidence-brief` | — |
| Call Coach | `call-coach` | other | A scored sales call with quoted evidence and the top 3 fixes for the next call | `call-scorecard` | — |
| Research Desk ★ | `research-analyst` | research | Sourced, dated answers with facts kept apart from inference | `evidence-brief`, `competitor-comparison` | — |
| Support Reply Desk | `customer-support-partner` | documents | A customer reply draft, an internal note, and a complete escalation when one is needed | `support-reply`, `bug-triage` | — |
| Interview Coordinator | `hiring-partner` | other | Interview loops with prep packs, anchored scorecards and an evidence-only debrief | `hiring-scorecard`, `meeting-actions` | — |
| Chief of Staff | `chief-of-staff` | productivity | A one-screen morning brief: meetings with prep, commitments due, replies waiting | `daily-brief`, `meeting-actions` | weekdays 08:00 |
| Spend Auditor | `spend-auditor` | data-analytics | Unused seats, duplicates and near renewals in your software spend, each with evidence and the saving | `spend-audit`, `data-quality-review` | day 1 of each month 09:00 |
| Request Triage Desk | `request-triage-desk` | automation | Yes, maybe or no for each event, sponsorship or speaking request, with scores and a reply draft | `request-scoring` | — |
| Ops Digest | `ops-digest` | automation | A Friday digest of overdue, due, done and new operations items | `workflow-playbook` | Fridays 15:00 |
| Home Care Log | `home-care-log` | other | A private care log for plants, pets and filters, with a weekend due list | `care-log` | Saturdays 09:00 |
| Bill Tracker | `bill-tracker` | other | Recurring charges, price changes and renewals from your statements, with the statement lines | `recurring-charges` | Mondays 09:15 |
| Dr. Eggbot | `dr-eggbot` | automation | Designs focused agents, skills and routines | `agent-designer`, `eggbot-getting-started`, `routine-healthcheck`, `agent-chat-healthcheck`, `working-with-teammate-agents`, `pstack` | weekdays 08:44 (paused); Mondays 08:49 (paused) |
| dr eggbot v2 | `dr-eggbot-v2` | automation | Agent designer | `agent-designer`, `pstack`, `routine-healthcheck`, `agent-chat-healthcheck`, `working-with-teammate-agents`, `eggbot-getting-started` | weekdays 08:44 (paused); Mondays 08:49 (paused) |

## Skills

| Skill | Category | Source |
| --- | --- | --- |
| [secure-code-guidance](skills/secure-code-guidance/SKILL.md) | coding | openai |
| [repository-threat-model](skills/repository-threat-model/SKILL.md) | coding | openai |
| [distinctive-frontend-design](skills/distinctive-frontend-design/SKILL.md) | design | anthropic |
| [internal-communications](skills/internal-communications/SKILL.md) | documents | anthropic |
| [decision-quality-check](skills/decision-quality-check/SKILL.md) | productivity | anthropic |
| [change-review ★](skills/change-review/SKILL.md) | coding | openbot |
| [bug-triage](skills/bug-triage/SKILL.md) | coding | openbot |
| [interface-critique](skills/interface-critique/SKILL.md) | design | openbot |
| [evidence-brief ★](skills/evidence-brief/SKILL.md) | research | openbot |
| [competitor-comparison](skills/competitor-comparison/SKILL.md) | research | openbot |
| [launch-notes ★](skills/launch-notes/SKILL.md) | documents | openbot |
| [meeting-actions ★](skills/meeting-actions/SKILL.md) | productivity | openbot |
| [project-plan](skills/project-plan/SKILL.md) | productivity | openbot |
| [support-reply](skills/support-reply/SKILL.md) | documents | openbot |
| [account-brief](skills/account-brief/SKILL.md) | research | openbot |
| [outreach-draft](skills/outreach-draft/SKILL.md) | documents | openbot |
| [campaign-analysis](skills/campaign-analysis/SKILL.md) | data-analytics | openbot |
| [data-quality-review](skills/data-quality-review/SKILL.md) | data-analytics | openbot |
| [workflow-playbook](skills/workflow-playbook/SKILL.md) | automation | openbot |
| [hiring-scorecard](skills/hiring-scorecard/SKILL.md) | other | openbot |
| [acceptance-check](skills/acceptance-check/SKILL.md) | coding | openbot |
| [pr-follow-up](skills/pr-follow-up/SKILL.md) | coding | openbot |
| [api-skill-builder](skills/api-skill-builder/SKILL.md) | automation | openbot |
| [prototype-build](skills/prototype-build/SKILL.md) | design | openbot |
| [alt-text](skills/alt-text/SKILL.md) | design | openbot |
| [accessibility-audit](skills/accessibility-audit/SKILL.md) | design | openbot |
| [build-spec](skills/build-spec/SKILL.md) | design | openbot |
| [voice-edit](skills/voice-edit/SKILL.md) | documents | openbot |
| [search-content-brief](skills/search-content-brief/SKILL.md) | documents | openbot |
| [call-scorecard](skills/call-scorecard/SKILL.md) | other | openbot |
| [daily-brief](skills/daily-brief/SKILL.md) | productivity | openbot |
| [spend-audit](skills/spend-audit/SKILL.md) | data-analytics | openbot |
| [request-scoring](skills/request-scoring/SKILL.md) | automation | openbot |
| [care-log](skills/care-log/SKILL.md) | other | openbot |
| [recurring-charges](skills/recurring-charges/SKILL.md) | other | openbot |
| [agent-designer](skills/agent-designer/SKILL.md) | automation | openbot |
| [eggbot-getting-started](skills/eggbot-getting-started/SKILL.md) | automation | openbot |
| [routine-healthcheck](skills/routine-healthcheck/SKILL.md) | automation | openbot |
| [agent-chat-healthcheck](skills/agent-chat-healthcheck/SKILL.md) | automation | openbot |
| [working-with-teammate-agents](skills/working-with-teammate-agents/SKILL.md) | automation | openbot |
| `humanizer` | documents | humanizer |
| `spec-driven-development` | coding | addyskills |
| `test-driven-development` | coding | addyskills |
| `code-review-and-quality` | coding | addyskills |
| `debugging-and-error-recovery` | coding | addyskills |
| `security-and-hardening` | coding | addyskills |
| `planning-and-task-breakdown` | productivity | addyskills |
| `tdd` | coding | pocockskills |
| `diagnosing-bugs` | coding | pocockskills |
| `grill-me` | productivity | pocockskills |
| `make-interfaces-feel-better` | design | interfacefeel |
| `accessibility-engineering` | coding | addyskills |
| `api-and-interface-design` | coding | addyskills |
| `ci-cd-and-automation` | automation | addyskills |
| `code-simplification` | coding | addyskills |
| `documentation-and-adrs` | documents | addyskills |
| `performance-optimization` | coding | addyskills |
| `frontend-ui-engineering` | design | addyskills |
| `git-workflow-and-versioning` | coding | addyskills |
| `incremental-implementation` | coding | addyskills |
| `shipping-and-launch` | productivity | addyskills |
| `idea-refine` | productivity | addyskills |
| `context-engineering` | coding | addyskills |
| `handoff` | productivity | pocockskills |
| `teach` | research | pocockskills |
| `improve-codebase-architecture` | coding | pocockskills |
| `domain-modeling` | documents | pocockskills |
| `defuddle` | research | obsidianskills |
| `transcript` | research | ytskills |
| `building-incident-response-playbook` | other | cyberskills |
| `analyzing-sbom-for-supply-chain-vulnerabilities` | other | cyberskills |
| `conducting-phishing-incident-response` | other | cyberskills |
| `conducting-api-security-testing` | coding | cyberskills |
| `auditing-terraform-infrastructure-for-security` | coding | cyberskills |
| `loopy` | productivity | loopyskills |
| `agent-reach` | research | agentreach |
| `browser-harness` | automation | browserharness |
| `codebase-memory-install` | coding | openbot |
| `minions-install` | automation | openbot |
| `skillclaw-install` | automation | openbot |
| `oh-my-hermes-install` | automation | openbot |
| `building-vulnerability-scanning-workflow` | other | cyberskills |
| `building-threat-hunt-hypothesis-framework` | other | cyberskills |
| `conducting-post-incident-lessons-learned` | documents | cyberskills |
| `configuring-tls-1-3-for-secure-communications` | coding | cyberskills |
| `analyzing-threat-actor-ttps-with-mitre-attack` | research | cyberskills |
| `conducting-cloud-incident-response` | other | cyberskills |
| `conducting-malware-incident-response` | other | cyberskills |
| `building-incident-timeline-with-timesketch` | other | cyberskills |
| `detecting-container-runtime-threats-with-falco` | coding | cyberskills |
| `building-vulnerability-exception-tracking-system` | other | cyberskills |
| [openmontage-install](skills/openmontage-install/SKILL.md) | automation | openbot |
| [sales-prospecting-playbook](skills/sales-prospecting-playbook/SKILL.md) | research | openbot |
| [sales-signal-playbook](skills/sales-signal-playbook/SKILL.md) | research | openbot |
| [sales-lead-qualification](skills/sales-lead-qualification/SKILL.md) | research | openbot |
| [sales-account-navigation](skills/sales-account-navigation/SKILL.md) | productivity | openbot |
| [sales-cold-email-sequence](skills/sales-cold-email-sequence/SKILL.md) | documents | openbot |
| [sales-linkedin-outreach](skills/sales-linkedin-outreach/SKILL.md) | productivity | openbot |
| [sales-selling-to-startups](skills/sales-selling-to-startups/SKILL.md) | documents | openbot |
| [sales-offer-and-closing](skills/sales-offer-and-closing/SKILL.md) | productivity | openbot |
| [sales-objection-handling](skills/sales-objection-handling/SKILL.md) | documents | openbot |
| [sales-discovery-call](skills/sales-discovery-call/SKILL.md) | productivity | openbot |
| [sales-demo-playbook](skills/sales-demo-playbook/SKILL.md) | productivity | openbot |
| [sales-deal-negotiation-and-map](skills/sales-deal-negotiation-and-map/SKILL.md) | documents | openbot |
| [sales-knowledge-base-setup](skills/sales-knowledge-base-setup/SKILL.md) | documents | openbot |
| [sales-competitive-battlecards](skills/sales-competitive-battlecards/SKILL.md) | research | openbot |
| [sales-cold-calling-playbook](skills/sales-cold-calling-playbook/SKILL.md) | productivity | openbot |
| [sales-email-deliverability](skills/sales-email-deliverability/SKILL.md) | productivity | openbot |
| [sales-inbound-speed-to-lead](skills/sales-inbound-speed-to-lead/SKILL.md) | productivity | openbot |
| [sales-post-call-followup](skills/sales-post-call-followup/SKILL.md) | documents | openbot |
| [sales-champion-enablement](skills/sales-champion-enablement/SKILL.md) | documents | openbot |
| [sales-proposal-and-sow](skills/sales-proposal-and-sow/SKILL.md) | documents | openbot |
| [sales-roi-business-case](skills/sales-roi-business-case/SKILL.md) | research | openbot |
| [sales-enterprise-procurement-rfp](skills/sales-enterprise-procurement-rfp/SKILL.md) | documents | openbot |
| [sales-pipeline-review-and-forecast](skills/sales-pipeline-review-and-forecast/SKILL.md) | productivity | openbot |
| [sales-call-coaching-audit](skills/sales-call-coaching-audit/SKILL.md) | research | openbot |
| [sales-closed-lost-revival](skills/sales-closed-lost-revival/SKILL.md) | documents | openbot |
| [sales-founder-led-playbook](skills/sales-founder-led-playbook/SKILL.md) | productivity | openbot |
| [sales-referrals-and-warm-intros](skills/sales-referrals-and-warm-intros/SKILL.md) | documents | openbot |
| [sales-renewals-and-expansion](skills/sales-renewals-and-expansion/SKILL.md) | productivity | openbot |
| [cs-sales-to-cs-handoff](skills/cs-sales-to-cs-handoff/SKILL.md) | productivity | openbot |
| [cs-customer-onboarding-plan](skills/cs-customer-onboarding-plan/SKILL.md) | productivity | openbot |
| [cs-account-health-scoring](skills/cs-account-health-scoring/SKILL.md) | research | openbot |
| [cs-executive-qbr-and-ebr](skills/cs-executive-qbr-and-ebr/SKILL.md) | documents | openbot |
| [cs-churn-prevention-and-save](skills/cs-churn-prevention-and-save/SKILL.md) | productivity | openbot |
| [cs-customer-advocacy-and-case-studies](skills/cs-customer-advocacy-and-case-studies/SKILL.md) | documents | openbot |
| [am-strategic-account-planning](skills/am-strategic-account-planning/SKILL.md) | documents | openbot |
| [am-expansion-and-cross-sell](skills/am-expansion-and-cross-sell/SKILL.md) | productivity | openbot |
| [am-escalation-and-crisis-response](skills/am-escalation-and-crisis-response/SKILL.md) | documents | openbot |
| [revops-crm-architecture-and-stages](skills/revops-crm-architecture-and-stages/SKILL.md) | productivity | openbot |
| [revops-territory-quota-and-comp](skills/revops-territory-quota-and-comp/SKILL.md) | research | openbot |
| [revops-win-loss-and-funnel-audit](skills/revops-win-loss-and-funnel-audit/SKILL.md) | research | openbot |
| `pstack`, with the 58 skills `pstack-<name>` of [bundles/pstack/skills](bundles/pstack/skills) | coding | cursor |

★ Featured on first publication. Existing Featured settings are preserved on reruns.

## Attribution

The 35 original dani-dex team Skills use the repository PolyForm Noncommercial 1.0.0 license. The five existing adapted Skills retain their pinned OpenAI or Anthropic source attribution and Apache-2.0 license. Each generated bundle contains the applicable LICENSE.txt and NOTICE.txt; the build also produces UPSTREAM_NOTICES.md.

`bundles/pstack/` is an unchanged copy of the `skills/` and `agents/` of the pstack plugin by Lauren Tan from the pinned `cursor/plugins` commit, under the MIT License, without `skills/statechart/scripts/test/`. The app and the account service refuse a skill archive with more than 200 files, and that test suite alone has 377. It is a pack in `catalog.json`: the build publishes it as the one Skill `pstack`. Its archive holds an index `SKILL.md`, the `LICENSE`, a `NOTICE.md`, and each folder of `skills/` as `skills/pstack-<folder>/`. The app installs each of those as a skill folder of its own, beside `pstack`, under one lock entry: one download and one install receipt. In Markdown, the build renames links, `/<name>` commands and `<name>` mentions of other pstack skills to `pstack-<name>`, removes `disable-model-invocation` so `$pstack-<name>` works with every provider, copies `agents/` into each skill that names a subagent, and adds a closing `pstack in dani-dex` section. Links to files that no skill installs go to the pinned commit. To update it, copy the new upstream `skills/` and `agents/`, remove `skills/statechart/scripts/test/`, update the pinned commit in `catalog.json` and `NOTICE.md`, and increase `catalogVersion`.

## Seed skills

`bundles/seed-skill/` holds ten of the eleven Agent Skills of [seed-skill](https://github.com/Jakeschincariol/seed-skill) by Jake Schincariol, pinned at commit `fde88957238bd3bc28e80e1fe0b252a64507b108`, under the MIT License (`licenses/MIT.txt`). They are `seed-coach`, `seed-dataroom`, `seed-deck`, `seed-investors`, `seed-market`, `seed-model`, `seed-plan`, `seed-scout`, `seed-terms` and `seed-updates`. Each is a vendored archive: the upstream folder unchanged, plus `LICENSE.txt` and `NOTICE.txt`. Only `SKILL.md` changes: the frontmatter description is cut to the 500 character limit (the full text is kept under "When to use") and a closing `seed in dani-dex` section is added. The scripts use the Python standard library. `seed-scout` and `seed-investors` read public App Store and SEC endpoints and send nothing else.

`seed-closer` is not included. It sends outreach email through a connected inbox, and a Skill here must not assume one. To update, copy the new upstream folders, update the pinned commit in `catalog.json` and increase `catalogVersion`.

## Humanizer and agent-skills

`bundles/humanizer/` holds the `humanizer` Skill (its `SKILL.md` only) of [blader/humanizer](https://github.com/blader/humanizer) by Siqi Chen, pinned at commit `a32f24407364c74c812b43c15926d638bee1e072`, under the MIT License (`licenses/MIT-humanizer.txt`). `bundles/addy-skills/` holds six Skills of [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) by Addy Osmani, pinned at commit `57d90c8b288b6d87787e6451f24af6e095ef4488`, under the MIT License (`licenses/MIT-addy-skills.txt`): `spec-driven-development`, `test-driven-development`, `code-review-and-quality`, `debugging-and-error-recovery`, `security-and-hardening` and `planning-and-task-breakdown`. The folders are copied unchanged; the build shortens the frontmatter description to the marketplace limit and adds a short section to `SKILL.md`. To update, copy the new upstream folders, update the pinned commit in `catalog.json` and increase `catalogVersion`.

`bundles/pocock-skills/` holds three Skills (`tdd`, `diagnosing-bugs`, `grill-me`) of [mattpocock/skills](https://github.com/mattpocock/skills) by Matt Pocock, pinned at commit `58af1d77d729302e277e034758973e42561a63f8`, under the MIT License (`licenses/MIT-pocock-skills.txt`). `bundles/interface-feel/` holds `make-interfaces-feel-better` of [jakubkrehel/make-interfaces-feel-better](https://github.com/jakubkrehel/make-interfaces-feel-better) by Jakub Krehel, pinned at commit `7e2fab591128e6d41fa03e04f4a4926136c0b3cf`, under the MIT License (`licenses/MIT-interface-feel.txt`).

## More copied skills

`bundles/addy-skills/` also holds twelve more Skills of addyosmani/agent-skills, and `bundles/pocock-skills/` four more of mattpocock/skills (`handoff`, `teach`, `improve-codebase-architecture`, `domain-modeling`), at the same pinned commits and licenses. `bundles/obsidian-skills/defuddle` is from [kepano/obsidian-skills](https://github.com/kepano/obsidian-skills) by Steph Ango, MIT (`licenses/MIT-obsidian-skills.txt`). It needs the free `defuddle` command line tool, and the Skill offers to install it. `bundles/youtube-skills/transcript` is from [ZeroPointRepo/youtube-skills](https://github.com/ZeroPointRepo/youtube-skills) by TranscriptAPI, MIT (`licenses/MIT-youtube-skills.txt`). It needs a free TranscriptAPI key, and the video link goes to transcriptapi.com; the Skill text says so. `bundles/cybersecurity-skills/` holds five Skills of [mukul975/Anthropic-Cybersecurity-Skills](https://github.com/mukul975/Anthropic-Cybersecurity-Skills) under the Apache License 2.0 (`licenses/Apache-2.0-cybersecurity-skills.txt`), each with LICENSE.txt and NOTICE.txt. Each upstream `LICENSE` file inside a copied folder is replaced by the bundle's LICENSE.txt.

## Install-this-tool Skills

`agent-reach` and `browser-harness` are copies of the Skills of [Panniantong/Agent-Reach](https://github.com/Panniantong/Agent-Reach) and [browser-use/browser-harness](https://github.com/browser-use/browser-harness) (MIT). `loopy` is from [Forward-Future/loopy](https://github.com/Forward-Future/loopy) (MIT). In `agent-reach` the English `SKILL_en.md` is the `SKILL.md`, and its version field holds the pinned commit. `codebase-memory-install`, `minions-install`, `skillclaw-install`, `oh-my-hermes-install` and `openmontage-install` are original dani-dex guides (`"toolGuide": true` in `catalog.json`, so the prompt-only rule about outside commands does not apply to them). Each names the free, open-source tool, its license and the exact install step from that project's README, and tells the agent to ask before installing and to show real output.

Not included: the Composio awesome list (no license in the repository) and Resemble Detect (no public repository found). OpenMontage is AGPL-3.0. The Skill `openmontage-install` is original text that links to the project and names its license; it copies none of the project code, and the license and attribution stay with the project.
