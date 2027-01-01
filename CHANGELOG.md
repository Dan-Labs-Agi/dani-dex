# Changelog

## [Unreleased]

## [0.85.4] - 2027-01-01

### Fixed

- When Dani could not be set up on this computer, the message above the composer now says why instead
  of "Dani is not installed on this computer yet". A setup that failed used to look the same as one that
  never started.
- An update that waits for a quiet moment no longer waits forever. A message queued behind a usage-limit
  reset, or a run that never finished, used to keep the app from installing any update at all; it now
  restarts after ten minutes and records what it interrupted.

## [0.85.3] - 2027-01-01

### Added

- An image or video step in a workflow can make up to 4 results at a time. Set **Batch** in the settings of the step. The Generate button shows the total credits and the number of results. The results are made at the same time: up to 4 with credits, and up to 2 with a ChatGPT or Grok subscription. A joined server must also be on the new version for this; an older server makes them one after the other. Each result that is not ready yet shows its progress below the card. A result that fails shows a **Retry** button with its price in credits.
- An idle Claude or Pi chat, task or channel thread with 200K or more tokens of context compacts itself
  before its 1 hour prompt cache expires. This costs less than when the next message reads the full
  context again with no cache. The chat shows "Context compacted before the prompt cache expired" and
  the token counts before and after. dani-dex reads the cache time from each answer of the provider, so
  this happens only when the provider really keeps a 1 hour cache. On a joined server, the server must
  also be on the new version.
- Server settings → Providers → Claude or Pi has a "Compact before the cache expires" switch. It is on
  by default. Turn it off to keep the full context of idle chats.
- An agent can now ask for your location when a request needs it, such as "restaurants near me". It
  shows a card in the chat, and nothing is sent until you answer it. In the mobile app, **Share once**
  sends the phone's current location one time; on a computer you can type a place. The server gives the
  location to the agent and does not save it. **A server must also be on this version.**
- dani-dex credits. Buy credits for yourself or for a server from the Credits button in the page rail,
  or from Settings > Billing. The buy page has a slider and six packs in three tiers (Basic, Plus and Max), and the
  selector in the window corner sets who gets the credits. A server owner can move credits from their own balance to
  a server and back. This works in the desktop app and in the web client. Before checkout, a
  confirmation shows the total with VAT and asks for the billing country when it is not set. You
  can pay in EUR, USD, PLN or BRL. When a server is removed or deleted, its credits go to the
  owner's balance. Packs start at €10 or $10, and the discount grows from 10% on the smallest pack
  to 40% on the largest. A dollar pack has fewer credits than the euro pack at the same price. Each
  pack shows how many images and videos it buys with named models. Each purchase gets an invoice
  with VAT. The Terms now have a credits section: bought credits do not expire and are not refunded.
- In the server menu, a card at the top shows your credits, with a Get button to buy more. The
  submenu of each server starts with the same card for the credits of that server. On the buy page, a server owner can move their own credits to the server.
  This works in the desktop app and in the web client.
- Free monthly credits with a paid license. After the free trial, each paid month gives the license
  owner 50 credits with Starter, or 100 credits plus 50 for each extra user with Team. A yearly
  license gives them every month. Free credits are used first and expire at the end of their month;
  Settings > Billing shows how many expire and when. Moved to a server, they keep the same end date.
- Settings > Billing shows your credit activity under the balances: purchases, moves, free credits
  that you got or that ended, refunds, and each generation with its model, credits and status. Tabs
  show all activity, only used credits, or only added credits. A server owner or admin also sees the
  activity of the server's members, with their names; a member sees only their own server activity.
  This works in the desktop app, with a joined server and in the web client.
- dani-dex models in workflows. An image or video step can use an dani-dex model, which dani-dex
  credits pay for, with no other sign-in. The model list shows the logo of the company that made each
  model, and the price of each step in credits. On a
  server, the server's credits pay. On a computer that hosts a server, that server's credits pay too.
  Elsewhere, the credits of your account pay. A charge is exact to 0.1 credit, and you can
  move tenths of a credit. A failed or refused generation, or one that takes too long, uses no credits. A generation that was sent
  always gives its file: it continues when you stop the run, and after the app closes or restarts.
  When the network fails, the step shows the error at once. Retry then gets the same generation, so
  you do not pay again, unless you changed the step. When a server signs in to an account during a
  generation, it still gets the file and does not pay a second time.
  A batch makes up to 4 results with an dani-dex model at the same time. Each result is a separate
  charge, and a failed result uses no credits. A result in progress shows its time in the result
  list, and you can select it to see its progress.
  When your credits do not pay for the full batch, you cannot start the step.
  A new video step starts at the default length of its model. A model that takes only a first frame
  shows no last-frame input.
  This works on this computer, on a joined server and in the web client.
  A joined server must also be on the new version to show these models.
- The account service records credit events in product analytics: purchases, moves, free monthly
  credits, and the model, kind and outcome of each generation that uses credits. The events have the
  account ID and fixed values only, with no prompt, file, job or server ID. The Privacy Policy
  describes them.
- The account service keeps a credit audit log of each credit change and each failed credit action:
  checkouts, purchases, moves, refunds, free credits, and the hold, charge or release of each
  generation, with the error code and the processor status of a failure. It keeps no prompt or file,
  and deletes a record after 400 days. `bun apps/auth-api/scripts/credit-audit.ts` lists and sums the
  records for an account, a server or a job.
- Agent pictures have three new shapes: a ghost, a jellyfish and an octopus, in the plush and the flat style. Select them in the agent settings. An older dani-dex app shows a similar older shape with the same eyes.
- Choose the Signal server of a server in Server settings > General, on this computer, a joined
  server and the web client. The list shows the latency that the server measures to each Signal
  server, and "Automatic" keeps the nearest one. When the chosen Signal server does not answer, the
  server uses another one and goes back when the chosen one answers again. A joined server must also
  be on the new version.
- Workflows: when you type `{{` in a step prompt, task, question or message, a list shows the fields that earlier steps give. Type to filter the list, use the arrow keys, and press Enter or Tab to add the name. On a joined server, the trigger fields show only when the server is on the new version.
- Workflows: a new `openbot.workflow` file format holds one workflow with its asset files. Agents and channels go in by name, connections and media accounts are left out, and a schedule keeps its timezone. A file with a secret in a step is refused. A file from a newer dani-dex is refused with "update required" and the names of the steps that this version does not know. Export and import come in a later change.
- Workflows: a step prompt, task, question or message has an "Insert field" button when earlier steps give fields. It opens the same list as typing `{{`. Each row shows the step that gives the field and its choices or its type, for example "priority · LLM · high, low".
- A workflow output step can have a message. The step sends the message in place of its input. `{{name}}` in the message, title, labels and person of an output takes the value of a field from an earlier step. A notification now uses the output title. On a joined server, the server must also be on the new version.
- You can pause a workflow. Open the workflow menu and select Pause. A paused workflow does not start
  from its schedule, webhook, chat mention or GitHub event, and the canvas shows "Paused" with a
  Resume button. You can still run it by hand. Occurrences of a schedule that come while the workflow
  is paused are skipped. On a joined server, the server must also be on the new version.
- You can export a workflow to a file and import it again, on this computer or on another server.
  Open the workflow menu and select Export or Import workflow. The file keeps the steps, the notes
  and the files of the workflow. Agents and channels go in by name: when you import, you choose the
  agent or channel for each name. Connections and media accounts are not in the file; connect them
  again after you import. An imported workflow starts paused. A workflow with a secret in a step is
  not exported, and dani-dex shows the steps to change. On a joined server, the server must also be on
  the new version.
- Workflows: a schedule, GitHub, Discord, Telegram or Slack trigger now gives fixed fields to the steps after it, such as `{{title}}`, `{{author}}` and `{{labels}}` for a GitHub issue, `{{channel}}` and `{{text}}` for a chat message, and `{{weekday}}` and `{{local_date}}` for a schedule. A check such as `author = ana` can use them with no model step. On a joined server, the server must also be on the new version.
- KiloCode is now a model provider. Pick KiloCode when you choose a model for a bot, and use its free models without a subscription.
- Add a glasses entry to settings and a short blurb for each app.
- Update the Mac app from inside the app without an Apple developer signature. The app downloads the new build, checks it, swaps it in and reopens.
- Voice read-aloud now works with Cartesia, Fish Audio, Gradium and Sarvam using your own API key.
- Tests that KiloCode free models appear and rank first in the model picker.
- A full-duplex voice loop that listens while it speaks and stops the reply when you talk over it. Not yet connected to the settings screen.
- A streaming chat client for the voice loop that works with the free OpenCode Zen tier or your own Kilo key.
- A voice session that joins speech to text, the streamed chat reply and speech output with barge-in.
- Speech start and end detection for the full-duplex voice loop.
- A voice chat reply call between the app window and the free OpenCode Zen tier, used by the full-duplex voice loop.
- A Full-duplex voice (beta) switch in voice settings. It listens through the microphone, answers with the free OpenCode chat tier and speaks the reply. Talking over a reply cuts it off.
- Start with a team: add a group of bots (Dev, Research or Life admin crew) in one tap. Chief leads, every member reads the same shared rules.
- Billing, credits and Invite friends no longer show an account service error; they now say the feature is not offered (the app is free). Needs the account worker redeploy.
- Invite friends now creates a personal link and code, and records friends who sign up with it. Free, no credit involved.
- KiloCode and OpenCode now download in the background on first launch, so no manual install is needed.
- Cartesia, Fish Audio and Gradium spoken replies now have model, voice, custom voice ID and speed options, with Free and Paid tags. Gradium speech uses its current endpoint.
- Dictation can now use Cartesia Ink Whisper, Fish Audio Transcribe and Gradium Speech to Text with your own key. One key covers dictation and spoken replies for each provider.
- Server invitations now work end to end: single-use 24 hour links, permanent links, email invites, revoke, and the member list.
- Full-duplex voice is now tested with Cartesia, Fish Audio and Gradium for both speech to text and text to speech.
- Add ten startup fundraising skills to the marketplace: market sizing, financial model, pitch deck, pitch coach, competitor scout, investor finder, data room, term sheet reader, business plan and investor updates.
- The 0.81 feature set: new workflow answers and credit pages, usage rings in the page rail, more voice providers, the browser extension with sync, and the watch connection. Dani's own look, characters, hosts and prompts are unchanged.
- Sign in on the Dani Dex phone app with a 6 digit email code. The code email now uses the Dani Dex look with the Chief logo.
- Added seven free, open-source Skills to the team launch catalog: Humanizer, Spec First, Test First, Multi-Axis Code Review, Root-Cause Debugging, Security Hardening and Task Breakdown.
- Added 45 more free, open-source Skills to the team launch catalog, including engineering practice, a web page reader, a YouTube transcript reader, security Skills and install guides for five free tools.
- Voice read-aloud can now use Google Gemini with your own Google AI Studio key.
- A Dani provider option that routes across model sources automatically, so chats keep working
  when one source is down or busy.
- An Open Instinct option on the Pi harness everywhere a harness is chosen, including the custom
  provider "Runs on" list, next to Pi and Hermes.
- An "Import from ChatGPT or Claude" panel in the memories window. It copies a fact-only extraction prompt, parses the pasted list, removes credential-like text, and saves only the entries you keep.
- A CI brand gate checks every pull request for retired product names and domains in the strings people can see: translations, provider display names, app metadata, workflows, documentation and marketplace content. A hit in a new file, or more hits in a file than the allowlist records, fails the build. Each allowlisted file carries the reason it cannot change yet - the load-bearing application identifier, a domain still to repoint, the historical changelog - so cleanup work shrinks the list instead of growing it.
- A provider with no models and no endpoints yet now offers an "Add provider" button in the model picker, so adding an endpoint takes one click.
- Full-duplex voice conversations can now use a Groq or Gemini chat model with your own API key, in addition to the free OpenCode tier. Choose the model in Voice settings.
- The Gradium voice list now offers 76 voices across English, French, German, Portuguese and Spanish, each labeled with its language, instead of 10.
- Gradium spoken replies can use any of its 1,449 voices: choose a language, then pick a voice from that language's list.
- A Storybook story for the cloud voice options, so CI renders the Gradium language and voice rows.
- A contract test for the provider driver registry: one driver per provider, and every call a runtime makes.
- A team host can now run a custom provider on Hermes or Open Instinct, not only OpenCode or Pi.
  Older hosts keep the two harnesses they know.
- Agent settings now has a character picker, so each agent can use any of the six characters.
- Add a free chat service for the phone app, so you can chat when your computer is off. It needs a signed-in account and uses free models only. Free models can use chats to improve them, so do not send private information.
- Figma can now connect through its hosted server with a Figma sign-in, as well as through the desktop app.
- Added the Agent Team blueprint format, a validator against the launch catalog, and an installer.
- Every harness and model Dani Dex supports now ships in one install, so you can switch between them from the picker without a separate download. Providers whose runtime is not installed say so, with a button to install it.
- The dynamic island can now hide itself when it is not in use, with a switch in Settings.
- Seven GTM Skills in the Marketplace: Market Research Brief, Buyer Signals, Evidence-Backed Messaging, GTM Test Plan, Post Engager Outreach, Hiring Signal Outreach and Multichannel Lead Follow-Up. Each is an original instruction set written for our tools, adapted from PumpGTM's free GTM skill library, and each names its source at the end. The catalog moves to v8.
- Added a Grants and Credits Hunt team to the marketplace. A scout finds and qualifies programmes, a filer files the ones that need no founder, a gatekeeper checks every claim first, a chaser owns follow-up timing, and a redeemer turns approvals into a usable balance. The team ships with written handoffs and an always-ask list.
- Run a selected OSWorld-Verified task set with Dani computer use and score it with the official evaluator.
- Add six Marketplace Skills for Reddit, X, and LinkedIn. Use them to find relevant conversations, draft posts and replies, and review evidence and platform rules before sharing.
- Agents can create a receive-only AgentMail inbox and read incoming mail. Gmail signup stops when Google needs the user.
- The Marketplace has 17 new marketing skills for customer research, positioning, launch planning,
  acquisition, retention, measurement, and creative campaigns.
- Start a Distribution group chat from New channel before you connect Postiz. Complete Postiz sign-in in Marketplace to let the team check Reddit, X and LinkedIn accounts. The team can prepare downloadable content and publish specific posts when you approve them.
- Added 12 handcrafted B2B sales skills to the marketplace catalog (v11): prospecting playbook, signal playbook, BANT and MEDDPICC lead qualification, account navigation, cold email sequences, LinkedIn outreach, selling to startups, offer and closing mechanics, objection handling, discovery calls, upside-down demo playbook, and deal negotiation with Mutual Action Plans.
- Added ten handcrafted fundraising skills to the marketplace production catalog (v12): `raise-readiness`, `investor-narrative-memo`, `warm-intro-mapping`, `investor-cold-outreach`, `investor-meeting-brief`, `investor-pipeline-ops`, `dilution-and-cap-table`, `term-sheet-negotiation`, `diligence-and-references`, and `board-deck-and-post-close`.
- The Marketplace has 30 more marketing skills for research, brand strategy, search, content,
  partnerships, retention, campaign production, and planning.
- Add 20 Marketplace Skills for frontend design, development, testing, and maintenance. Each Skill includes an implementation reference.
- Add 17 Marketplace Skills for running a Reddit, X, and LinkedIn presence. Plan calendars, launches, and ad pilots; manage community and incident replies; draft newsletters, documents, and video; and review what worked.
- Ask for a Recruiter, SDR, or Growth Marketer in chat to start an agent with instructions, a skill, and a preferred model for that role. For a joined server, update the host to use the persona marketplace.
- Added six business teams with written handoffs for sales, launch, fundraising, support, hiring and spend review.
- Added six marketplace agent templates for prospecting, campaign content, fundraising research, support triage, spend review and founder operations.
- Added five scheduled workflow starters with approval or alert gates for outreach drafts, competitor changes, support triage, spend anomalies and investor updates.
- Added 16 deeper handcrafted B2B sales skills to the marketplace catalog (v21), expanding the founder sales suite to 28 skills: knowledge base setup, competitive battlecards, cold calling playbook, email deliverability, inbound speed-to-lead, post-call executive follow-up, champion enablement, proposals and SOWs, ROI business cases, enterprise procurement and RFPs, pipeline review and forecasting, call coaching audits, closed-lost revival, founder-led sales playbook, referrals and warm intros, and renewals/expansion.
- Add 13 Marketplace Skills for creator campaigns, TikTok, Instagram Reels, and YouTube Shorts, plus Reddit feedback follow-up, X product updates, and LinkedIn partner events.
- Prefill onboarding profile details (name, avatar, workspace domain, locale) and initial agent welcome context automatically from Google/Gmail login, with inline name editing on the first-run screen.
- Added fifteen deeper handcrafted fundraising skills to the marketplace production catalog (v22): `pitch-deck-architecture`, `investor-financial-model`, `bottom-up-market-sizing`, `competitive-moat-positioning`, `investor-list-and-targeting`, `data-room-architecture`, `vc-partner-meeting-prep`, `investor-qa-objection-drill`, `series-a-readiness-audit`, `angel-and-syndicate-rounds`, `yc-and-accelerator-apps`, `bridge-and-down-round-strategy`, `non-dilutive-capital-stack`, `founder-equity-and-legal-hygiene`, and `monthly-investor-updates`.
- Choose from 62 agent roles in the persona marketplace, including roles in sales, marketing, product, engineering, finance, legal, HR, and operations. Each role starts with its own instructions, workspace skill, tool recommendations, and preferred model.
- Added 12 handcrafted post-sale revenue, Customer Success, Account Management, and RevOps skills to the marketplace catalog (v27), bringing the full B2B revenue suite to 40 skills: sales-to-CS handoff, 30/60/90 customer onboarding plan, account health scoring, executive QBR/EBR, churn prevention and save playbooks, customer advocacy and case studies, strategic account planning, expansion and cross-sell, escalation and crisis response, CRM pipeline architecture and hygiene, territory/quota/compensation design, and win-loss and funnel audits.
- Added 12 group-chat teams for distribution, growth, sales, investor relations, customer success, release operations, executive operations, hiring, and vendor review.
- Added 12 marketplace agent templates with scheduled reviews and clear approval boundaries.
- Added eight workflow starters for content repurposing, inbound leads, recruiting, customer health, meeting follow-up, SEO, campaign reporting, and grant deadlines.
- Marketplace now has 18 recruiting and people operations Skills for role intake, hiring, onboarding, performance, HR policies, and offboarding.
- Add 18 Marketplace Skills for finance and operations. Reconcile accounts, plan cash, prepare invoices and board updates, review purchases, and document recurring work.
- The Marketplace has 18 new frontline customer support Skills. Use them to triage and route tickets, write and review replies, communicate incidents, review refunds and disputes, write help center articles, and report customer feedback. The catalog moves to v30.
- Add 17 Marketplace skills for SQL, dashboards, retention, funnels, experiment results, forecasting, spreadsheet models, data cleaning, and business reviews.
- Marketplace now includes 18 product management Skills for requirements, discovery interviews, prioritization, roadmaps, launches, pricing, metrics, experiments, release notes, and competitive teardowns.
- 19 ecommerce Skills in the Marketplace for Shopify and Amazon listings and search, product photography, feeds, inventory planning, paid acquisition, email and SMS flows, reviews, returns, compliance, and unit economics. The catalog moves to v33.
- Added 18 Marketplace Skills for small-business legal and compliance work. Prepare contract reviews and redlines, privacy notices and rights requests, SOC 2 evidence plans, and records for trademarks, equity, entities and vendors for professional review.
- Let OSWorld benchmark models select visible accessibility elements for clicks and use screenshot coordinates when no element matches.
- Add `BASH` and `PYTHON` guest code actions (`--code-actions` / `--no-code-actions`) to the OSWorld-Verified benchmark harness alongside GUI actions.
- Compare offline computer-use harness changes on fresh OSWorld-Verified guests. Keep the better overlay only when the official score improves with the same reported model backend.
- Resume an interrupted comparison after a transient endpoint error without rescoring a complete incumbent.
- Browse and search role personas in Marketplace, then start an agent in one click. Requests like “give me the recruiter” also start a persona directly from chat, using an available provider when the preferred one is unavailable.
- Browse and install agent teams such as Money Hungry Dog from Marketplace on the local desktop. Each team adds its agents and opens its shared channel.
- Context import has a prompt for each source (Instinct, Grok Bot, ChatGPT, Claude). Each asks for facts, preferences, projects, people and tone in one reviewable form, with no secrets.
- The offline harness loop can keep a record of the changes it tried, the harness problem each one
  addressed, and what the evaluation then measured. With `--sim`, it does not propose a change that
  was already measured without a gain under the same model, tasks and step cap.
- A script checks different wordings of one instruction with the free Dani models. It keeps a new wording only when the score is clearly better, writes each try to a record, and can go back. It has a limit for calls and for time.
- `docs/end-to-end-checklist.md` lists how to test each main feature on a packaged build.
- Each finished agent turn is saved on this computer, with secrets masked, so failures can be studied and
  fixed. The newest 500 turns are kept. Set `DANI_HARNESS_CAPTURE=0` to turn this off.

### Changed

- dani-dex 101 explains how to connect a provider, choose agent permissions and share work between agents. Guides also has two new articles about repeatable tasks and using saved project files for recurring work.
- The list of image and video models that use dani-dex credits shows only the models that the service can make at this time. A step that uses a model that is not available stops with an "unavailable" message and does not use credits.
- Pictures that a workflow step sends to the image and video service are kept there for up to three days. Before, they were kept for up to one day.
- The interface uses SolidJS 2.0.3, with the bug fixes released after 2.0.0.
- The "1 hour" prompt cache setting in Server settings → Providers now also applies to Pi agents, and
  the setting is on the Pi page too. Before, it applied only to Claude. The other choice is now called
  "Provider default". A custom endpoint on Pi does not get the long cache field, because a strict
  server can refuse it.
- When a chat has thread tabs, the chat header shows only the agent name, not the agent title. The tabs get more space.
- An agent in a workflow step that asks for answer fields now gives its answer with the `workflow_answer` tool. dani-dex checks the answer at once and tells the agent what to correct, so the agent can fix it in the same turn. An agent that does not call the tool still ends its reply with the JSON object, as before.
- Workflows: a step prompt, task, question or message shows each `{{name}}` field as a chip. Backspace removes a whole chip. A chip for a field that has a problem, for example a field that not every path gives, has the warning color and shows the problem when you point to it. The saved text stays `{{name}}`, so copy, paste and older versions work as before.
- Workflows: the field list that opens after `{{` is smaller, with one line for each field. It shows the step icon of each field, makes the typed letters bold, puts fields that start with the typed text first, and shows "No matches" when no field agrees with the text.
- Workflows: a single `{` also opens the field list, and the field you pick is saved as `{{name}}`. After a single `{`, the list closes when no field matches, and Enter adds a new line until you type a letter or use the arrow keys, so JSON and code in a prompt stay easy to type.
- Workflows: a step no longer shows the line with its answer fields or its check below the prompt. The Answer fields and Check buttons in the step toolbar still show them.
- Workflows: the Answer fields popover shows one row for each field: a type icon, the name and, for "One of", its values on the same line. Other types show their type name there. Click the icon to change the type (Text, Number, Whole number, Yes or no, List, One of). The remove button shows when you point to a row. "Add field" adds a row. The saved text stays `name: type`, so older versions read it as before. Text that the rows cannot show stays in the old text box.
- Workflows now have a format version. An older dani-dex opens a workflow that uses newer steps or settings as read-only, and does not change it. A server refuses a new step setting that it does not know, with a message to update dani-dex. A setting that is already saved stays as it is, also after a server transfer.
- A workflow step now shows a problem when it uses an answer field that some paths into it do not give, such as the other branch of a condition, another trigger or the first pass of a loop. Mark the field optional (`name?`) or give it on every path. It also shows a problem when two steps before it can give the same field in the same run. Agents cannot add these problems with `edit_workflow`. Saved workflows run as before.
- Duplicate now makes a paused copy of a workflow, so the copy does not start from the same triggers
  as the original. Resume the copy when it is ready.
- Workflow answers are stricter. `int` and `integer` fields now take whole numbers only. A number field takes a JSON number or decimal text, not `0x10` or other forms. A list field needs a list, not one text. A model or agent reply with no JSON object, or with a field name in the wrong case or a field that the step does not ask for, gets one more try with the problem. A webhook body with a field name in the wrong case is refused.
- A list value in an agent task or a model prompt now comes as a JSON list. An approval question shows answer values as plain text, not in JSON quotes.
- A workflow model step that runs on Claude and asks for answer fields now gives Claude the exact shape of the answer. Claude returns an answer that fits, so the step needs fewer retries. Other providers work as before.
- Workflows that you move with an dani-dex transfer file are paused. A step from a newer version of dani-dex is kept as a locked note, and the workflow is not skipped.
- When the browser comes back from a sign-in page that is no longer active, the page now tells you to
  go back to dani-dex and start the sign-in again. Before, it said only "No sign-in is waiting for
  this. It may have ended."
- The public site, contact mail and download links now use dani.danlab.dev and team@danlab.dev. The dock icon, the phone icon and the site icon are the crowned Dani mark. Agent instructions name the assistant Dani Bot.
- Show the product name as Dani Dex in the sign-in screen and other interface text.
- Send app usage analytics to the Dani Dex account service.
- Show the Composio sign-in first and the API key as a second option.
- Use the new Telegram bot name.
- New Chief artwork for the app icon, the loading screen and the welcome animation.
- The skills and agents marketplace now lists the Dani Dex catalog, and you can install from it in the app.
- Raise the app version to 0.76.2 so the apps that are already installed see the new build in the update feed.
- Raise the app version to 0.81.2 so the apps that are already installed see the new build in the update feed.
- Raise the app version to 0.81.4 so an installed 0.81.3 can pick it up from the update feed.
- The loading screen, loaders, social preview images and Chrome extension icon now show the Dani Dex Chief character instead of the old mascot art.
- The working indicator in the sidebar is now plain colored dots instead of the old ball images.
- Added a build that makes the Linux server app for always-on hosts.
- Raise the app version to 0.81.5 so an installed 0.81.4 can pick it up from the update feed.
- Stopped exporting 173 internal renderer type definitions that no other file imports, keeping each type local to its module.
- Add an architecture map, a shorter README with setup, test and release commands, and a short README for each app and package that had none.
- Removed two workflows that cannot run usefully: the Linux-only direct build, which the desktop release workflow already covers, and the Android APK build, which has no app source on main. The macOS ZIP size check in the release workflow now compares with the latest published release instead of a release that no longer exists.
- Team API response helpers now take `unknown` response bodies instead of a broad `object` type, matching the codecs that consume them.
- Migration tests no longer module-mock the migrations registry; `migrateDaniDexDatabase` accepts an optional migration list, so simulating an older build is a plain option instead of a module swap.
- Raise the app version to 0.81.6 so an installed 0.81.5 can pick up the latest voice, invitation, and avatar fixes from the update feed.
- Record the released database schema for 0.81.6.
- Raise the app version to 0.81.7 so an installed 0.81.6 can pick up the Gradium voice picker and the notification list avatar colour fix from the update feed.
- Record the released database schema for 0.81.7.
- List Hermes and Open Instinct first when you pick where a custom provider runs. Before, OpenCode
  came first.
- Raise the app version to 0.81.8 so an installed 0.81.7 can pick up Hermes and Open Instinct as the first choices for a custom provider, the team host choice of those harnesses, and the connect QR code scheme fix from the update feed.
- Record the released database schema for 0.81.8.
- The README shows the product hero, download buttons and architecture picture again.
- Version 0.81.9: the Windows logo size fix, the agent character picker, and the Chief-only crown.
- Remote sessions can use a free fixed-credential relay when no paid relay is configured, so a phone on mobile data can reach the desktop.
- Dani Dex and Dani Mobile now read one shared character kit, so every agent has the same character, name and colour rules on the computer and the phone.
- Shared activity pictures are now named dani-activity.png.
- The Dani provider in model pickers and lists now shows the Dani character picture.
- The website now links only to our real X, LinkedIn and GitHub pages. Discord and the other social links are gone.
- The sign-in and connect result page in the browser has a new calm Dani look, with a clear success or error state.
- Agents now run only through Hermes. Agents that used Codex, Claude, OpenCode, Kilo Code or another separate provider move to Dani Free Auto, and those providers no longer appear in the model list or the provider settings. An agent that moved shows a note in its settings.
- Only the Chief agent keeps the purple crown colour. Every other agent gets its own colour instead of inheriting purple.
- Long page reads in the browser bridge now return up to 40,000 characters instead of 12,000, and a cut-off read says what is missing and how to reach it.
- Browser screenshots can optionally come back as an image the model can see. Off by default.
- Computer-use checks now say "could not check" instead of "no" when a driver payload does not carry the field they depend on, so a missing field reads as a missing field rather than as a failed action.
- An agent that learns skills now learns from a fix that worked. When a tool step fails and the next
  step works, the memory review starts at the end of that turn. It does not wait for 20 turns. The
  review marks the step that worked, so a saved skill keeps the fix and the error as a pitfall.
- Agents answer directly and use the approval the user already gave.
- The hosted free route keeps the agent's instructions when a chat has no tools.
- Group development scripts, backend modules, and desktop services by purpose so related code and
  tests are easier to find. This does not change how the app works.
- Streamlined first-run onboarding to cut redundant pre-launch steps (skipping the pre-login language wheel and mandatory macOS computer-use gate, auto-applying Google locale) and launch a personalized 4-agent Business crew in one click.
- A working agent no longer treats access as permission. Having the account, the file or the tool
  is not the same as being allowed to use it, and the agent now says so in its own instructions.
- When a step is refused for safety, the agent stops there. It no longer tries another tool or
  model, hands the step to someone else, or splits it up to get around the refusal.
- A blocker that changes the outcome is now reported even when the user cannot fix it, instead of
  being held back until it becomes the user's problem.
- The desktop app opens faster and uses less memory. It also takes less space on the disk: about
  70 MB less on Linux.
- The agent pictures move only while you can see them and use the window.
- A change to another chat blocks the window for less time, most of all when you go through many chats.
- The free Dani model gets more of the chat, and always your last message.
- Dani uses fewer model requests for each turn. It does not make a separate title request, and its tools and skills are listed one time.
- When the free models reach their limit, Dani tells you in seconds and shows one message, not two.
- The app shows its name as Dani Dex in all texts.
- A starter crew says a short hello and asks one question.
- The product name is Dani Dex in the whole app, also in tool names, file names and program names. Your chats, agents, settings and sign-ins stay as they are. Old links still open the app.
- Agent tools are now called `dani` and `dani_browser`. Old names still work, and old chats still show their steps. If you added an MCP server with the name `dani` or `dani_browser`, give it a different name.
- On Linux, the program and the menu entry are now called `dani-dex`. If you pinned the app to the dock, pin it again.
- The app now includes its license and the notices of the third-party software.
- Agents get shorter instructions with the same rules, so each message uses a little less of the model limit.
- New installs name their data files after Dani Dex. An existing install keeps its files and their
  names, so its data stays in place.
- Settings from environment variables now start with `DANI_DEX_`. The desktop app still accepts the
  old `OPENBOT_` names.
- Ask before an agent saves a skill that it learned. Before, new installations saved it without a question.
  Your own choice in Server settings > Skill learning stays.
- In Automatic, ask before saving a skill from a chat that contains text from a web page, an app, another
  agent, or more than one person.
- Delete the saved record of a turn together with its message, thread, chat or agent.

### Removed

- Removed the unused main-process full-duplex voice session wrapper and its tests; full-duplex voice runs through the renderer controller.
- Removed five Dani account client helpers that nothing called (sign-in opener, incremental sync, record put/delete, sign-out).
- Dropped the unused Kilo gateway endpoint constant and its redundant test from the voice chat stream.

### Fixed

- Settings > Mobile Connect shows the QR code again when the clock of the computer is a few minutes ahead. Before, "New code" always showed "No active code".
- When you add or reconnect a Gemini account, Google now asks which Google account to use. Before, Google signed in the account that was already signed in to the browser, so a second Gemini account was the same Google account and had the same used quota.
- Agent answers in Telegram, WhatsApp, Slack and Discord no longer show `[redacted]` in place of
  email addresses, site names or other normal words. Before, a saved password or key that was also
  part of a word, such as the name of your company, hid that word. A chat post now hides text in a
  known key format, such as an API key, a private key or a token, and a saved secret only when it
  stands alone. A joined server sends the chat posts of its agents, so the server must also be on
  this version.
- A message that you send to a Claude agent while it works now gets to the agent at once. Before, when the agent ran a subagent or another long tool, it read your message only after that tool was done, so it did not change its plan in time. The agent now stops the running tool and reads your message. A running shell command continues in the background.
- Use the server's response style in branched chats, side threads and the Tasks view on the desktop and the
  web. Before, these views kept the classic style when the server used the natural style.
- Steer a teammate's answer into the running turn of a branched chat or a side thread, as in the main chat.
  Before, the answer waited until the thread's turn ended. On a joined server, the server must also be on
  the new version.
- A hosted or self-hosted server that stops responding now starts again by itself after 10 minutes. Before, dani-dex could stop when the server was low on memory, and the server stayed offline until someone restarted it. The server gets this fix with its next update.
- In the workflow model picker, the button logo is level with the model name.
- When an MCP server stopped accepting your sign-in, the Sign in card in the chat showed only
  Continue, and Marketplace > Apps still showed "Signed in" with only Sign out. Your agent asked you to
  sign in, but you had no way to do it. Now, when the server refuses the sign-in also after dani-dex
  renews it, dani-dex ends that sign-in. The card and the server's page show Sign in again. On a joined
  server, the server must also run this version.
- On a joined server, a member who asked an agent to add an MCP server could not sign in to it: Sign in
  said that only the person who added the server, or an admin, can change it. Now the member who asks
  for a new server is the person who added it, as when the member adds it in Marketplace > Apps. The
  server must also run this version.
- An agent can no longer save a workflow step with a setting value that dani-dex does not know, such as an unknown model effort or chat-app action. The agent gets the list of values to use.
- An app on a joined server shows a workflow as read-only when a step has a setting value from a newer version, so a save does not change that step.
- A Telegram trigger in a workflow that you moved to another computer or server started for every linked chat on the new server. Before, the move cleared its chat to "Any linked chat". Now a moved Telegram, Slack or Discord step shows **Choose chat**, **Choose workspace** or **Choose server**, and it does not start or send until you choose one. The move also clears the channel and the roles of the old server.
- A workflow with steps from a newer dani-dex could lose those steps. When another member or an agent changed the workflow while your change waited to save, dani-dex merged the two and saved the steps that it could not read as locked notes. Now it does not save a workflow that it shows as read-only, and the server refuses a save that turns a step into a locked note.
- One workflow that has a step that dani-dex cannot read no longer stops the workflow list, the chat triggers and the run list. dani-dex opens that workflow read-only and tells you to update dani-dex. It does not save, run, restore, duplicate or export it, and a move to another computer or server leaves it out and tells you. So the step stays as it is. Joined servers do not show that workflow until you update the server.
- When an agent starts a workflow with input, dani-dex now checks the input against the answer fields of the trigger and refuses a start with wrong or missing fields. A start with no input works as before.
- A retried workflow step now checks its answer with the answer fields of its run, also when the workflow was changed after the run started.
- "Run one step" no longer uses an old answer of a step before it when that step failed or stopped the last time it ran. It asks you to run that step again first.
- In a condition check, an apostrophe inside a word such as `it's` no longer hides the `and` or `or` tests after it.
- Steps that you paste into a workflow on another server no longer keep the agents, channels, files and connections of the first server.
- A pasted or duplicated video step keeps its first and last frame when you copy the frame steps with it.
- A workflow step that uses an answer field now fails with a clear error when the step that gives the field failed or was stopped, instead of running with an empty value. When a step before it gives answer fields, a `{{name}}` that none of them gives also fails the step. A check on a missing value is now false, also for `!=`.
- When you pressed Sign in again for an MCP server before you finished the first sign-in page, the
  first page no longer worked. If you finished it, the server stayed signed out. Now both pages
  work, and the page that you finish signs you in. This also applies to a joined server, when this
  computer and the server are both on the new version.
- A video in the chat has a Download button in its player controls again. Since 0.72.0, Download
  was only in the menu of a right-click on the video, so many users could not download a video.
- A video that an agent attaches in the chat shows at its full size again, not as a small square
  with cut-off controls.
- Agents can now see who answered a card. Before, a click in the desktop app on the computer that
  runs dani-dex did not save who answered, and agents could not read the name from any card, so an
  agent asked again in chat for an approval that you already gave. On a joined server, the server
  must also be on this version.
- An agent on a joined server can now transcribe the sound of a video that has no captions. Before,
  the video reader said that no speech recognition model was set up in Settings → Voice, but that
  tab changes only your own computer, so nobody could fix it for the server. An owner or an admin
  now chooses, downloads and removes the speech recognition model of a server in Server settings >
  Agent defaults > Speech recognition, on the desktop app and in the web client. The server must
  also be on the new version.
- When dani-dex cannot read the plan usage of a connected provider, such as Grok, the left rail now
  keeps the provider with a dashed ring. Its card says "Could not read usage", and dani-dex reads it
  again later. Before, the ring went away with no reason, and the provider looked disconnected. A
  provider that has no plan usage, such as one that uses an API key, still shows no ring. A desktop
  joined to a server and the web client show the same ring when the server is also on the new
  version.
- When someone adds the dani-dex Telegram bot to a group without the link from the app, and then
  mentions it, the bot now answers once with how to connect the chat: Marketplace → Apps → Telegram,
  then Add to a group or Open a direct chat. Before, the bot stayed silent. This needs the new Signal
  service; the app and the server do not need an update.
- When a server cannot connect Bitwarden or Vaultwarden, the error now says which step failed: the
  sign-in (check the server address and the API key), the unlock (check the master password), or
  the "Shared with dani-dex" folder. The server must also be on this version.
- On Windows, when Windows security settings such as Smart App Control stop a provider program after
  an update, such as Pi, the provider row now says so and tells you to use a different provider.
  Before, it showed "Download failed. Try again.", and each try failed in the same way.
- Settings > Providers > Custom provider now says when OpenCode is off and shows a "Use OpenCode"
  button that turns it on. Before, the page showed "Checking" with no end and a grey Add button, so
  you could not add a custom endpoint.
- When a server member cannot update a server because remote updates are off, the message now tells
  the user of that computer where to turn them on: Settings > Updates > "Allow updates from server
  members".
- The Gemini (Antigravity) model list is read again about every 10 minutes while Gemini runs, so a
  model that Google gives your account later, such as Gemini 4 Neon, can show in the model picker
  without a restart. Before, while agents used Gemini, the list stayed the same until dani-dex or the
  server restarted. On a joined server, the server must also be on this version.
- The "Storage almost full" card, the free space in Server settings > Storage and the disk in Usage
  show disk sizes as your computer shows them. Before, a 245 GB disk showed as 228.2 GB. The storage
  of a hosted server plan does not change. When the disk is on this computer, the card says "this
  computer" and not the server name.
- A full path to a document in an agent answer, such as a `.docx`, `.pages` or `.rtf` file, shows as a
  file you can click to open it, as a `.pdf` path already does.
- Agents now write a link to a file whose path has spaces in a form that the chat can open. Before, the
  chat showed the raw link text, and you could not click it.
- When the computer or server that runs dani-dex cannot reach GitHub, for example because it cannot
  find addresses (DNS), connecting GitHub now tells you to check its internet connection and DNS
  settings. Before, it showed only "dani-dex cannot reach GitHub: fetch failed".
- Sign in to an MCP server that signs in only at a different address of the same service, such as
  COROS at `mcp.coros.com`, now says which address to use and offers "Use this address". Before,
  Sign in opened no page and showed a technical English sentence. On a joined server, the server
  must also be on the new version.
- When dani-dex cannot read your logins in 1Password, the 1Password page in Marketplace now says why
  and what to do. Before, the page showed "Connected" with no error, while agents could not use your
  1Password logins.
- After you open a skill from a chat and close the Skills window, the window no longer opens again each
  time you go back to that agent from another agent.
- When the page of "Sign in on this computer" cannot load, dani-dex closes the window and tells you to
  check the internet connection and open the sign-in window again. Before, the window stayed blank, and
  Done said that dani-dex found no sign-in.
- A model that you turn off in a provider's Models settings no longer shows in the model picker and the
  Backup models list of every agent when one agent still uses it. Only the agent that uses it keeps it, and a
  new agent does not start on it. On a joined server, the server must also be on this version.
- In the Vault, a saved card saves its changes again. Before, Save showed "An object could not be
  cloned." and kept the old values. A change of the agents of a card from its row works again too.
- A video file in a chat message now shows at its full size, with all its controls. Before, when the
  message had little or no text, the video was very narrow, and the time, the file size and some
  buttons were cut off.
- A provider account that you add after the first, such as a second ChatGPT account, now shows its own
  models in the model picker also when it is slow to list them. Before, a list that took more than 5
  seconds left only the models of the first account until the app started again. On a joined server,
  the server must also be on this version.
- "Add backup model" and the question that a usage limit asks now offer the models that only one of
  your accounts serves, for that account. Before, they offered only the models that all accounts
  share. The iPhone and Android app does not change yet.
- When your Claude settings or your organization limit the effort of a Claude model, for example to
  Medium, the Effort list now shows the higher levels as locked and says why. Before, High and Max
  were missing with no reason.
- An empty file (0 bytes) no longer attaches as if it were correct. dani-dex now says that the file is
  empty or that it cannot read it, and asks you to save the file again and attach it again. Before,
  the agent got an empty image and said that only PNG and JPEG images can open.
- When an agent opens an empty image, it now learns that the file is empty, not that the image type
  is wrong.
- On a joined server, this check needs the new version on the server too.
- In the desktop app, Esc closes the Usage, Schedule, Tasks and pricing pages and goes back to
  Agents, as it does for Settings. Before, Esc did nothing on these pages.
- On Windows, when the Google sign-in page for Gemini does not open, you can now select "Log in with code".
  dani-dex shows the sign-in link, and you paste the code from the Google page. Before, Gemini stayed on
  "Connecting" with no link for 10 minutes.
- When an agent asks you to do a step on a browser page, such as a CAPTCHA, and you hide the message
  box at the bottom of the page, the small tab that stays now has an "I’m done" button. Before, the
  button was only in the message box. When you hid the box, or it was hidden when the agent asked,
  the page had no "I’m done", and you had to go back to the chat to end the step.
- On a joined server, the browser no longer offers "Sign in on this computer" while an app sign-in returns
  to the server itself, such as a Google consent for a program that waits on `localhost`. That sign-in
  showed a Google error on your computer. Select Open and finish it in the server browser.
- When a password or code card is sent after the agent stopped waiting for it, the card now says
  "This sign-in request has ended. Ask the agent to try again." It no longer tells you to check the
  connection, and a joined server no longer reports it as a server error (`host/500/team_api_error`).
  The server must also be on this version.
- When a joined server did not connect in 30 seconds, the app said "The host is not reachable." or
  "The WebRTC host did not connect.". It now says whether this computer cannot reach the dani-dex
  connection service or the server did not answer in time, and that dani-dex connects again
  automatically.
- In Agent settings > Advanced, you can click Start for New chat while the agent works. A message
  then tells you to wait until the agent finishes, or to stop it. Before, the button was disabled
  with no reason.
- When an agent reply that was longer than the chat window appeared in full, the chat scrolled to
  the end of the reply, so you had to scroll up to find where it started. The chat now shows the
  start of such a reply. A short reply still scrolls into view as before, and "Scroll to latest
  message" takes you to the end.
- When a provider does not confirm in time that it started a message, the chat now tells you in your
  language that dani-dex does not send the message again and waits up to 5 minutes for the agent to
  start. If the agent does not start, the chat tells you to send the message again. Before, the chat
  showed a technical English notice that did not say what happens next, and the notice stayed after
  the agent finished.
- When an agent reply named an image by its file path, for example as plain text or as a Markdown
  image, the chat showed only a file chip or the image description, and you did not see the image.
  Now the chat shows the attached image below the reply.
- In an allowed WhatsApp group, a reply to a post that an agent or a routine made now goes to the WhatsApp Orchestrator. Before, dani-dex saved the reply but no agent got it, although the group screen says that people can reply to the number's messages. A joined server must also be on the new version for this.
- On a Linux Wayland desktop where dani-dex cannot type or click in other apps, such as GNOME 50 or
  KDE Plasma, Settings > Computer Use now says that Computer Use is limited on this desktop, and
  tells you to use the dani-dex browser for tasks on websites. Before, it said that Computer Use was
  ready.
- In the Marketplace, an app that needs no sign-in and no key, such as Apple apps, now shows
  "Connected" only after its server starts and answers. When the server does not start, dani-dex
  does not add the app and tells you why, for example "Could not connect Apple apps: The server
  stopped before it answered", and you can click Connect again. Before, the app showed "Connected"
  also when its server could not start, and agents then could not use its tools.
- In "Waiting for replies", a failed request to a teammate now goes away when the agent asks that teammate again. Before, the failed rows stayed until you wrote a new message, also after a new request was successful.
- In Marketplace > Apps, the MCP server form no longer saves a header name that has a space or a
  symbol, such as `Authorization Bearer`. The form now marks the header key and tells you to put the
  key or token in Value. Before, the server was saved and its test showed a technical error. A
  server that already has such a header shows the same message the next time that you edit or test
  it. Agents that add an MCP server also get this message. On a joined server, the server must also
  be on the new version to refuse the name when a mobile app or an older app saves it.
- In Schedule, a paused routine now shows once on each day, with its paused mark. Before, a paused
  routine that repeats often filled each day with its planned runs, and the runs that will happen went
  under "+N more". Past runs of a paused routine show as before.
- "Open file" on an HTML report, a code file or another file that dani-dex can show now opens the file
  in the side panel. Before, it opened Finder or the file manager and showed no message. Images, PDF,
  Office documents and text files still open in their default app.
- When an agent cannot use an MCP server that asks for a key, such as an API key or a bearer token,
  the message now tells you to choose Edit on the server's page in Marketplace, Apps, and enter the
  key under Headers. Before, it told you to choose Sign in, which does not work for these servers.
- When an agent asks for an API key, token or password in a chat, the card now shows the field and
  the Save button at once. Before, the card showed only "Add API key", and the agent told you to type
  the key in a field and click a button that you could not see. You still choose who can use the key
  in the same card, and the card shows "Saved to Vault" after you save it.
- A site can refuse a sign-in from a joined server. When you answer that step in a separate chat
  window, **Open** now shows the step in the main window with **Sign in on this computer**. Before,
  **Open** showed the full view of the server's browser, which covered that button.
- OpenCode starts when it needs more time to load its plugins, as it can on the first start after an
  update or with many plugins. Before, each start failed with "Internal error: Internal service
  failure" after about 10 seconds, and after three such starts dani-dex stopped trying. When OpenCode
  still cannot finish loading, the provider now says "OpenCode did not finish loading in time.
  dani-dex will try again." and tries again. After three starts that cannot finish, dani-dex stops, as
  before. An agent on a joined server runs on that server, so the server must also be on this
  version.
- When the window is too short for all the usage rings in the left rail, dani-dex now puts the
  accounts of one provider into one ring, with the provider logo. Before, the rail could move all
  your Claude accounts into a "+2" ring with no logo, so the Claude usage seemed to be missing. In a
  window that is tall enough, each account keeps its own ring. The number on a "+N" ring now counts
  each account in it.
- While an agent works, the light that moves over its activity text now uses less CPU and GPU. The light moves in about 14 steps a second instead of on each screen frame, so the computer stays cooler while you wait for an answer. The light looks almost the same as before.
- The text of an agent reply with an image now shows at its correct width at once. Before, while the
  image loaded, the text could show as a narrow column with one character on each line until you
  scrolled to the image.
- When all the agents that an agent asked have ended and one or more of them failed, the list above
  the message box no longer says "Waiting for replies" with a count such as "0/2". It now says
  "Requests ended", shows how many agents replied and how many failed, and keeps the failed rows
  until you send a new message or close the list.
- When you select text in a chat message across a file name, such as `README.md`, the Quote, Explain
  and Improve buttons now show. Before, they did not show when the selection touched a file name.
- Sign in on an MCP sign-in card in the chat no longer opens a Marketplace app page that has no sign-in.
  When the server belongs to a Marketplace app that needs no sign-in, such as Parallel, dani-dex first
  checks the server. When it works, the card says that it works without a sign-in, and Continue tells
  the agent to test it again. On a joined server, this works when you can manage its MCP servers.
- A page that an agent shows in a long chat now keeps what you did on it. Before, when new messages
  pushed the page up in a chat with more than 100 messages, the page loaded again when you scrolled
  back to it, and your clicks and selections on it were lost.
- Compact context in a channel now works while a message in the channel waits for its turn. Before,
  a message that waited for a provider that did not start blocked compaction, and the channel said
  "Wait until the work in this channel stops" for as long as the provider stayed down. When the
  provider of the members does not work, the channel now says so and tells you to refresh the
  providers. On a joined server, the server must also have this version.
- A routine that runs in a separate thread now shows each run in that thread as a short routine
  marker, as in the agent's chat. Before, each run added its full instruction to the thread as a
  message from you, so a long instruction hid the results. The agent still gets the full
  instruction. Runs from before the upgrade keep their text. On a joined server, the server must
  also be on the new version.
- When a site refuses a sign-in from a server, the sign-in card no longer opens the server's page. Before, a click on the page preview opened the server's browser, and a site such as Instagram showed only a blank white page there. The card now keeps you on **Sign in on this computer**. In a web browser, the card no longer shows **Open**, and it tells you to sign in from the desktop app.
- After you open a new thread or another thread of an agent, Back (the mouse back button, Alt+← or ⌘[,
  and the Back arrow) goes back to the main chat or the thread that you were in. Before, Back did nothing
  in a new thread, and the empty thread stayed open until you restarted dani-dex.
- When all models of a provider are turned off in Server settings > Providers > Models, the model
  picker said that the provider had no models, and agents still listed those models as available.
  The picker now says that no models of that provider show there, and where an admin turns them on
  when they are turned off.
  Agents now see which models are turned off and can tell you where to turn them on. For agents on a
  joined server, the server must also be on this version.
- Datadog accounts on the EU site can now connect from Marketplace with the new Datadog EU app.
  Before, the Datadog app connected only to the US1 site, and a sign-in to an EU account always
  failed with a long technical error.
- When an app server does not accept a sign-in, dani-dex now tells you to sign in again and to check
  that your account is on the same site or region as the app. Before, dani-dex showed the technical
  text from the server.
- With "Show agent steps" on, the agent chat shows the steps while the agent works, also on a server
  with the Natural response style. Before, the steps showed only under the reply, after the turn.
  This works in the desktop app, on a joined server and in the web app.
- A thread shows the subagents that its agent starts as a card with the status of each subagent:
  running, completed or failed. This works in the chat area and beside the chat. Click a subagent to
  see its work. Before, a thread showed only a plain list of their names.
- A click on the microphone no longer shows "Downloading voice model 0%" when the voice model is
  already on your computer. Before, this text showed at each click, so it looked as if the model
  downloaded again each time. The download text now shows only while a download is in progress.
- Keep a steered message in the queue without an error when a Claude turn ends at the same time.
  Before, the chat showed "Unknown Claude thread". The message now goes to the agent after the turn.
- An agent that uses Claude no longer tells you to choose "Ask first" or an auto-approve switch.
  These do not exist for Claude agents. Agents now get the Access choices that their provider has.
- Test connection on an MCP server showed "Connected" when the server listed its tools but its
  sign-in server could not register dani-dex, so the tools then failed with "Authentication
  required". The test now says that the server needs a sign-in app. On a joined server, the server
  must also be on this version.
- On Linux, "Open file externally" and "Open file" for an attachment, a shared file or a workspace file did nothing when no app on the computer could open the file. dani-dex now says that no app opened the file, and that you can download it and open it from your file manager. On a joined server, the attachment card no longer shows "Download failed" in this case.
- A PDF that you open from a file link in a chat now shows in the side panel. Before, the PDF tab
  stayed white, and only the attachment card under the message showed the PDF. This also applies to
  PDFs in the Shared folder and on a joined server.
- When **Personal number** is off for a WhatsApp number, the agent now sees the “Message yourself”
  chat in its list of places, and the WhatsApp settings say that this chat still reaches dani-dex.
  Before, the list and the settings did not show the chat, but dani-dex still answered and posted in it.
- When an agent in a channel shows you a setting, the channel now shows the setting card. Before, the agent said that a card was in the chat, but the channel did not show it. A card for an dani-dex setting opens the setting from the channel. A card for an agent setting tells you to open it in your chat with that agent. On a joined server, the server must also be on this version.
- On Windows, an MCP server that starts `ssh` can be saved and used again. Before, dani-dex did not give it the `ProgramData` folder, so ssh stopped at once and dani-dex said that the server stopped before it answered.
- In the desktop app, Download on an Image, Video or Asset step of a workflow, and in its full-screen
  viewer, did nothing. It now opens the save dialog, as it does for a chat attachment, also on a
  joined server.
- In an agent chat, you can stop each "Asked" request in "Waiting for replies". Point at the row, or move to
  it with the keyboard, and select the Stop icon. The request leaves the teammate's queue, so the teammate
  does not do old work, and the row shows "Stopped". When no row waits, "Hide this list" closes the list.
  This works on this computer, on a joined server and in the web client.
- Add the dictation microphone to a thread that is open beside the chat. Before, that thread had no
  microphone, and the main chat's microphone put the words in the main chat box instead of the
  thread.
- F12 now also closes Developer Tools while the Developer Tools panel has the focus.
- In a long chat, a text selection over many messages now stays complete while you scroll, and copy
  gets all of the selected text. Before, the start of the selection moved down when its message
  scrolled far out of view, and copy gave only part of the text.
- After you save a custom provider while a task runs, the Custom tab of the model picker says that the
  models of your endpoints load after the current task stops. Before, a search showed "No models match
  your search.", and the models of the saved endpoint disappeared with no message when other models
  were still in the list.
- When an agent reaches a usage limit and each of its automatic backup models is also at its limit,
  or failed a short time ago, the chat now says so. It also says that models of one account can
  share one limit, and that a backup model from another provider or another account lets the agent
  continue. Before, the chat showed only the provider's limit text, so it looked as if the backup
  did not start, and a switch to another model on the same Antigravity account failed again. On a
  joined server, the server must also be on this version.
- Finish an app sign-in from a phone or another computer. While dani-dex waits for the sign-in of a
  Marketplace app, paste the address that the other device's browser shows at the end, and dani-dex
  finishes the sign-in. Before, the sign-in waited until it stopped.
- On a joined server, when a custom endpoint model writes past its output limit three times, the
  chat warning and the "The thread failed" card tell you to choose a lower effort or another model.
  Before, they told you to set a larger Max output in Settings, but that field shows only on the
  computer that runs the server.
- Screen readers such as NVDA now read the list that opens when you type @ or $ in the message box,
  and they read each agent, skill, tab or thread when you move to it with the arrow keys. Before,
  the screen reader said nothing, so you could not know which item Enter would insert.
- Show the models of a custom endpoint that runs on Pi as soon as you save it, also when it is the first
  endpoint for Pi. Before, the model picker sometimes showed no models for the endpoint, and an agent on
  one of its models said "The endpoint this agent used was removed" until you restarted dani-dex. The
  server must also be on the new version.
- Show the extra text of an agent's question, such as a numbered list, in the Dynamic Island. Before,
  the island showed only the question and the choices. In the chat, the question card now keeps the
  line breaks of this text, so a list no longer shows as one long line.
- Remote desktop on a Windows computer whose graphics card cannot send a picture (for example some
  AMD Radeon drivers) no longer stays black. When no picture comes, the app says so, and the next
  connection uses a video setting that works on more computers. The server must also be on this
  version.
- A page in the agent browser that stops answering, for example because its script never ends, no
  longer blocks the tab. Before, the agent could not read the page, and Reload, Back, Forward and a
  new address also failed, so only closing the tab helped. Now Reload and the other navigation
  controls, in the Browser panel and for the agent, stop the stuck page and load the new one. When
  the agent cannot read a stuck page, it now learns that the page does not answer and that a reload
  fixes it, so it can tell you. On a joined server, the server must also be on the new version.
- After you choose "Use as backdrop" on a page or file in a chat, the message "The backdrop is set." now
  has an Undo button. Undo puts back the backdrop that you had before, so a click on the wrong button
  is easy to reverse.
- When your computer is offline for another computer or the browser, dani-dex now tells you what to
  check: that the computer is on, dani-dex is open, and Publish this server is on in Server
  settings > Members. Before, it only said that the host was offline.
- The browser setup steps now name Publish this server in Server settings > Members. Before, they
  told you to turn on remote access, a setting that dani-dex does not have.
- Tell the user when a provider refuses the saved API key or sign-in and the agent moves to its
  backup model. Before, the agent moved without a reason, went back to the refused key every 10
  minutes and failed again. Now the agent waits longer before each new try, up to one hour, and
  goes back as soon as you replace the key in Settings or sign in again.
- A Muse agent now runs when one of its apps starts slowly or does not start. Before, Muse stopped the full run with "invalid run configuration: Required MCP server … failed during startup", also when the agent did not need that app. Now the agent continues without the tools of that app.
- When an agent cannot move an agent or channel into a sidebar folder, or cannot make, rename or delete a folder, it now gets the reason, for example a folder name in place of a folder id, and can correct the call. Before, a ChatGPT agent saw only "dynamic tool request failed", the folder did not change, and the chat showed "Unknown sidebar section."
- When a routine run waits to start, an agent can now tell you why. Before, the agent saw only "queued" and could not explain a late reminder. Now it sees the reason: another reply still runs in the same chat, the provider did not start in time and dani-dex tries again, the usage limit is reached, or the provider needs sign-in. A joined server must also be on the new version for this.
- An agent question that expired or that you cancelled now keeps its questions and options in the chat, under "Questions expired" or "Questions cancelled". Before, the card showed only that line, so you could not see what the agent asked. This works on the desktop app and in the browser, as it already did in the phone app.
- When the computer cannot play a reply that you chose to hear with **Read aloud**, the app now shows "Could not read the reply aloud." Before, you heard nothing and saw no message. The **Listen** button in Settings > Voice now shows its error in the same case.
- **Read aloud** no longer shows for a reply that has no words to read, such as a reply with only a code block, a table, an image or a link. Before, choosing it did nothing.
- The first voice conversation now shows that dani-dex is getting the voice ready. While the voice models download, the "Hold to talk" button fills up and shows "Getting ready" with the percent, then turns into the button. Before, the voice bar looked ready during the download, but "Hold to talk" did nothing and nothing showed that a download was in progress.
- A voice model download that stops getting data for one minute now ends with "Could not download the voice model. Try again." Before, it could wait forever, and the voice conversation never started.
- `dani-dex-cli` and the Local scripts API now return the real agent ID when a short password or key that you saved in the Vault is part of that ID. Before, the agent list showed `[redacted]` in place of the ID, and `dani-dex-cli` said that no agent with that ID had Local scripts on. Secrets in the text of approvals and questions stay hidden.
- When the model provider of an OpenCode agent blocked a message because of its safety rules, the
  chat showed "RequestError: Internal error: …" or only "refusal", with no next step. The chat now
  says that the provider blocked the message, and tells you to send it again with different words,
  or to start a new chat or choose another model.
- A Claude agent can end a wake from its background subagents with no message and no notification
  when the work came from a quiet turn, also when a subagent ran its own commands. Before, the agent
  had to post a reply, such as ".", that notified you.
- File names in your own message are readable again when your bubble has the agent's color. Before,
  a file such as the pasted text of a long paste kept its blue file color on the colored bubble, for
  example blue on pink, and was hard to read. Now the file name has the same color as the text of
  the bubble. The small file badge keeps its color.
- On Windows, "Check agent" for a custom ACP agent no longer fails with "Error[ref:errno/EBUSY]" when
  the agent answered correctly. Before, dani-dex showed "The agent did not answer" when it could not
  remove its temporary folder at once.
- "Check agent" for a custom agent command that stops before it answers now shows the failure in the
  window. Before, dani-dex itself stopped.
- Replies in Hebrew, Thai, Chinese and other languages that dani-dex does not know now play aloud when you use an ElevenLabs or xAI voice. Before, dani-dex showed "Could not read the reply aloud. This language is not available yet." and did not send the reply to the voice service. The local voice still reads only the languages that it knows.
- An OpenCode chat now recovers when a text-only model refuses an image from earlier in the chat with "multimodal processing is not enabled". Before, dani-dex showed the server's raw error, and each next message failed the same way. dani-dex now starts a new OpenCode session with the chat history and sends your message again. When the model refuses again, dani-dex tells you to send the message without the file or to choose a model that can read files.
- A Gemini agent now gets the tools of a local MCP server that is slow to start, such as Serena, sooner. Gemini waits only 5 seconds for a server when a chat starts. Before, dani-dex then stopped the server and started it again from zero, so its tools came some messages later or not at all. dani-dex now keeps the server running and gives it to Gemini when Gemini asks again, so the tools are there from the next message.
- An OpenCode chat no longer stops working after the model refuses a file in the chat, such as a
  PDF that the agent opened. dani-dex now starts a new session with the chat history and tells you
  that a file in the chat can cause this, and to send the message without the file or select a
  different model. Your next message continues in the same chat. Before, each new message in that
  chat failed with "Invalid input", and only a new chat helped.
- The Muse page in Settings > Providers now says that Muse uses a saved Meta API key, not your
  sign-in. When a Muse request fails with a saved key, the chat now says that Muse used the key and
  that you can replace it, or remove it to use your sign-in. Before, the page showed the sign-in as
  connected, and the cause was only in the log.
- In Settings > Voice, each model in the "Model" list now shows its provider, for example "ElevenLabs Flash v2.5". Before, the list showed the provider name only as a grey group name that you cannot click, so ElevenLabs looked disabled.
- An agent that says it will do a task now does the task. Before, when the agent answered with
  words only, for example "I'll research the options now" or "Vou pesquisar isso agora", the
  request sometimes ended there, and you had to write "continue". Now dani-dex checks if the request
  is done and lets the agent continue. A short closing such as "Let me know if you need anything"
  still ends the request.
- After a restart, an agent no longer shows "ended the turn with no answer" for a teammate's result that it already handled before the restart. dani-dex gives such a result to the agent again one time. When the agent has nothing new to say, the turn now ends quietly.
- An agent's reply after it answers a teammate's request now stays in your chat. Before, when the turn ended, the reply moved into the closed card of the teammate's message, and "Search messages" did not find it. Replies that older versions already moved into the card stay there; click the card to see them.
- An update of a self-hosted server with AppArmor 3, for example on Debian 12, no longer shows an
  AppArmor parser error and "The AppArmor profile is not loaded." Such a server does not need the
  profile, so the update now skips it. The update to this release still shows the error one last
  time (#14348).
- On a Mac, you can now install an update when macOS runs dani-dex from a temporary copy while dani-dex is already in the Applications folder. Before, dani-dex did not install the update and told you to move it in Finder, and this did not always help. Now dani-dex checks the signature of the copy in the Applications folder and restarts from it. Then you can install the update from there.
- A contact card that someone shares in a WhatsApp chat now gets to the agent with the contact name and phone numbers. Before, the agent saw an empty message in the chat history and in new messages. Contact cards that dani-dex saved before this release stay empty.
- Codex live voice now works when Codex uses an OpenAI API key and you also added a ChatGPT account. Before, Settings → Voice still showed "Connect" after you signed in with ChatGPT, and you could not turn on live voice or choose its account. When the live voice account is "Automatic", live voice now uses your ChatGPT account, not the API key.
- When an agent posts text with one file to a Discord channel, the text and the file now arrive as one message. Before, Discord showed two messages: the text, and the file below it. A joined server must also be on the new version for this.
- When a provider account stopped offering an agent's model, the agent moved to its backup model, then went back to the old model about every 10 minutes and failed again. Now the agent stays on its backup model. It tries the old model again when you choose it for the agent, when you sign in to the account again, or after dani-dex restarts.
- An agent can now see its saved API keys when dani-dex cannot update a copy of a Vault key. Before, the agent got "dani-dex could not save the API key. Try again." when it only asked for the list of keys, and each retry failed the same way. When dani-dex cannot read the keys at all, the agent now gets a correct message, and the log shows the cause.
- Gemini (Antigravity) agents keep the tool search, so they can find and use the browser file upload
  and other dani-dex tools when Computer Use or many MCP tools are on. Before, the Gemini CLI could leave
  out the tool search, and the agent said that it had no upload tool. On a joined server, the server
  must also be on this version.
- When a Claude or ChatGPT usage limit ends before the time that the provider gave, messages that wait for an
  agent now start within about 15 minutes. Before, after dani-dex stopped the idle provider program, it could not
  read the usage again, so messages from teammates waited until the old reset time, which could be hours or days
  later. On a joined server, the server must also be on this version.
- A workflow loop runs each step one time per round. Before, when a loop went back to an earlier step, a step that read that earlier step and also a later one could run too soon with the old answer of the later step, and then run again. This could give two results for the same round, start an extra round, or run the last step two times.
- Scroll long chats smoothly. Before, a chat with more than 100 messages stuttered while you
  scrolled, most with tables and code blocks, and a short chat scrolled smoothly.
- On macOS, the display now turns off at your display sleep setting when your agents finish their work after they used Computer Use. Before, it stayed on for up to 10 more minutes.
- An agent no longer says that WhatsApp, Telegram, Slack or Discord is connected when dani-dex cannot read the saved keys of that connection, for example after dani-dex moved to another server without its keyring. The agent now shows the app card and tells you to connect the app again, as the Marketplace panel does.
- When an agent on a joined server asks for a password or a code, the browser page stays visible. You can scroll and click the page while the request is open. After you submit, the page comes back by itself, so you can go on, for example to click a **Save** button lower on the page. Before, the page view stopped and showed "Authentication changed the browser view". The server must also be on the new version for this.
- A page that an agent shows in the chat now has its own row in the agent dock: the page title and an **Open** button that opens the chat in the main window. Before, the dock showed only the title, as if it were a normal reply.
- When Grok does not start because the `allowed_models` setting in its config does not include its
  default model, dani-dex now says so, and says how to correct it. Before, a Grok update showed only
  "The new version did not start.", and the real reason was only in the log.
- When a custom provider refuses the effort of a model with a message such as "Unexpected reasoning effort high", the
  chat and the note of a teammate request now tell you to edit the efforts of the model in Server settings > Providers.
  Before, they showed only "Internal error" and the text of the provider.
- An agent now finds a saved memory when it searches for a Latin word or number that touches
  Japanese, Chinese, Korean or Thai text, for example "LP" in "制作LPを確認した". Before, it found
  the memory only when spaces were around the word.
- When an agent opens a page that goes on to a next page that loads slowly, the agent now gets the
  page. Before, the open stopped with "Navigation timed out." after 10 seconds and closed the new
  tab, so the agent could not use the site. The loading stops as before, the tab stays on the page,
  and the agent reads it. A page that fails to load, for example because the site cannot be reached,
  still closes its tab. On a joined server, the server must also be on the new version.
- A chat continues when the model provider does not accept the reasoning from an earlier turn, for example when OpenRouter sends a turn to a different model. dani-dex now starts a new session with the chat history and tells you to try again. Before, the chat showed a technical error such as "The encrypted content for item … could not be verified", and the next messages could fail in the same way.
- A computer that is connected to many servers at the same time no longer shows "Reconnecting" again and again after the connection service asks it to wait. The app now waits for the service, and then connects the servers one after the other.
- An agent chat on a joined server opens without a long wait while the pictures of another chat download. Before, a large picture download stopped all other requests to the server for up to a few seconds, so the next agent showed "Loading" until the picture was complete. Pictures also download faster. The server must also be on the new version for this.
- On a Mac, an agent with Computer Use no longer stops at "it has not been read yet" in apps such as Premiere Pro. The agent now reads the window in a way that lets it click there.
- An OpenCode agent that cannot take a message into its running turn now says so. Agent settings
  show that it cannot steer, and a message sent while it works shows "Send now" in the queue. Before,
  dani-dex showed Steer, but each steer failed, because the OpenCode copy that dani-dex installs today
  cannot steer. The server must also be on this version.
- Pi agents now work with Pi extensions from your own Pi setup that keep their first session.
  Before, dani-dex changed Pi to the chat's session after Pi started, so such an extension stopped
  Pi with "This extension ctx is stale" at each message, and the chat showed "Pi stopped
  unexpectedly before it finished this turn". Now Pi starts directly on the chat's session. On a
  joined server, the server must also be on the new version.
- In a long chat, the app no longer says that the provider sent no update while the provider compacts
  the context. Before, after one minute, "ChatGPT has sent no update for 1 minute." and "Waiting for
  ChatGPT…" showed together with "Compacting context", so a working agent looked stuck. Now the chat
  shows only "Compacting context" with its timer. When the compaction ends, the one-minute count
  starts again.
- An agent that gets the answer of another agent through a routine link can now end its step with
  nothing to report and stay silent, as the routine's own agent can. Before, it had to write a
  message, so each linked step of a scheduled routine put an extra message and a notification in its
  chat. The agents after a silent step are skipped. In a Test run, a linked agent still shows its
  answer.
- An agent with backup models set to switch without asking now continues an unfinished task on its backup model when a dropped connection or a timeout stops the task after it started work. Before, the task stopped with an error, and you had to send the message again.
- A Gemini agent set to Workspace only now sends messages to other agents and uses the dani-dex
  browser without asking you first, as Claude and Codex agents do. Before, each of these steps
  showed a "Grant permissions" card, so work that ran in the background stopped until you answered.
  Shell commands of a Gemini agent still ask you first.
- A Kimi model whose thinking is only on or off, such as K3.1 Pro Highspeed, now thinks by default,
  and **Effort** shows **High** next to **None**. Before, dani-dex offered only **None** and turned
  thinking off at each message, so a model that must think refused each message with "does not
  support disabled thinking mode". An agent that already uses such a model keeps **None**: select
  **High** in **Effort**. On a joined server, the server must also be on this version.
- In a channel, the lead agent writes its message after it gives a task to another member in the
  language of the people in the channel. Before, this message sometimes came out in English in a
  channel in another language. For a channel on a server, the server must also be on this version.
- When a Gemini (Antigravity) agent continues by itself after a subagent or a timer ends, the chat now shows its steps while it works. Before, the chat showed only "Thinking it through…" and showed all steps only when the turn ended or when you stopped it. A joined server must also be on the new version for this.
- Computer Use screenshots are now much smaller when they go to the model. Before, each screenshot added about 2 MB to every later message in the chat. After a few steps, replies became slow, and some providers refused the request because it was too large. For agents on a joined server, the server must also be on the new version.
- A ChatGPT (Codex) agent set to **Ask first** now asks you before it runs a command or changes a file. Before, it ran commands outside its workspace, `sudo` included, without an approval card. This also applies to its routines and channel work: they wait for your approval. When you change the setting while the agent works, the change starts with its next message. Select **Always allow** on a card to give the agent Full access. On a joined server, the server must also be on the new version.
- An agent's reply now gets to WhatsApp, Slack, Telegram or Discord when the agent writes the reply and then only reads the chat history or its memories. Before, an OpenCode agent's reply in that case stayed in dani-dex as a step note. The person in the chat got only a ✅ reaction, or "dani-dex finished without a written answer.". The reply now also shows as the answer in the agent's chat. A joined server must also be on the new version for this.
- On a Linux computer with a Wayland session, **Server settings > Remote desktop** now says "Needs an X11 session". Before, it said "Host component not installed", although the component is installed. To use remote desktop, sign in to an X11 session.
- In the web client, a large attachment on a slow connection no longer stops at the same point with "The attachment upload timed out." Before, a file of about 14 MB on an upload of less than about 2 Mbit/s stopped after one minute, and each retry stopped again. Now the upload continues while the server reports that it receives the file, and it stops only when the server reports no progress for one minute.
- On macOS, the agents dock no longer jumps when you move the pointer onto it, and the agent under the pointer gets the highlight. The dock window now grows only when the dock opens a chat, a menu or an animation, and a right-click menu still opens at the pointer.
- On a joined server, an HTML file that you open from its name in a reply or from a shared file link now shows as a page in the side panel, as it does on this computer. Before, the panel showed only its source code. This works in the desktop app and in the web app. Pictures that the page loads from files next to it do not show on a joined server.
- A message to a Gemini agent no longer fails with "Unknown model ID" when Gemini could not load its models from Google for a moment. Before, the message failed with only that text, also for a model that the list showed and that worked for the next message. Now dani-dex opens the Gemini session again. When Gemini still has no models, the chat says "Gemini could not load its models. Send your message again." On a joined server, the server must also be on this version.
- When a chat with a local model on Pi does not fit in the model's context window, the chat now tells
  you to load the model with a larger context length in Ollama or LM Studio, and to enter the same
  window in its dani-dex provider settings. Before, the chat showed only the model server's error,
  such as "the prompt is longer than the context length", and then "Nothing to compact (session too
  small)". On a joined server, the server must also be on the new version.
- When backup models are set to **Automatic**, an agent now switches to its next backup model when the provider refuses the request before the agent starts to work. An example is a relay that cannot send tool calls to the model. Before, the agent stayed on the same model, and each new message failed with the same error. A joined server must also be on the new version for this.
- A routine turn that dani-dex runs again on another pooled account no longer leaves the red error "All fibers interrupted without error" in the chat. Before, the banner stayed although the turn completed.
- When a Claude account reaches its Fable limit, the agent now waits until the limit resets, or moves to its next backup model or account. Before, dani-dex took the limit message for a spent credit balance: the turn failed, and the next message tried the same account again. This also applies to the Opus and other Claude limits when their message offers usage credits. For an agent on a joined server, the server must also be on the new version.
- Usage shows the estimated cost of Gemini 4 Neon turns on Antigravity, also for turns from before
  this version. Before, they showed "Unavailable" and the total cost left them out. On a joined
  server, the server must also be on this version.
- On Linux, the Cursor usage ring shows again with Cursor CLI 2026.11.22 and later. Before, the ring did not show when the Cursor CLI kept its sign-in in the system keyring.
- A failed site publish, replace or delete no longer leaves an error above the message box after the agent tries again and succeeds. The failed step still shows in the chat, and the agent still gets the reason.
- Find Hermes Agent on Windows after you install or repair it while dani-dex is open. Before, the Providers
  page showed "Hermes Agent could not start" or "not installed" until you restarted dani-dex. dani-dex now
  looks in the folder where the Hermes Windows installer puts Hermes, and also in the folders that an
  installer added to your Windows user or system PATH after dani-dex started.
- An agent whose last answer was only a picture showed "No messages yet" in the sidebar. The row now shows the picture's name. A picture with a Windows file path in a chat now also shows only its file name.
- A new Codex agent now shows its welcome question with three first tasks. Before, the agent could
  call a Codex question tool that does not work in dani-dex chats, and then show only a text greeting
  or stop with no question. Other questions from Codex agents now also show as question cards. On a
  joined server, the server must also be on the new version.
- An agent's messages no longer stay queued for good when its session settings do not load or save. Before, the agent sent no more messages until dani-dex restarted. Now, after 5 minutes, the settings panel shows an error and the queued messages send.
- A Claude agent that waits for long background work stays quiet when the work has nothing new. Before,
  Claude Code told the agent after some quiet turns to say what it was doing, and each of these status
  lines showed in the chat with an unread count and a notification.
- You can archive or delete a side thread that is open beside the chat. Right-click its tab in the side panel. Before, these actions were only on the thread tabs in the chat header. Undo puts a deleted thread back beside the chat.
- An agent error above the message box now goes away when a later reply in the main chat completes correctly. Before, an old error, for example a refused prompt from an earlier routine run, stayed there below the new replies.
- On Windows, chats and routines of a Claude agent with "Workspace only" access start again when
  Windows does not let dani-dex link the workspace skills folder. Before, each turn failed with an
  "EPERM: operation not permitted, symlink" error. In this case, the agent works without the skills
  in its workspace `.claude\skills` folder.
- On macOS, a Grok, Gemini, OpenCode or other sandboxed agent with "Workspace only" access now runs its commands in its sandbox without an approval card, as Codex and Claude agents do. Before, each command waited for "Allow", so a scheduled routine stopped until somebody answered. A command that tries to write outside the workspace still fails.
- dani-dex starts faster when you have many agents in channels with a long history. Before, each start read the full chat of every agent in every channel, and the window could freeze for minutes.
- A question card from a Hermes agent or another ACP agent stays open after the agent stops waiting for the answer, for example after the 300-second tool limit of Hermes. You can still answer it, and the agent gets your answer as your next message. Before, the card showed "Questions expired" and refused the answer.
- A workflow agent step now shows "Queued" while its message waits for the agent to take it, for example while the agent works on other messages. Before, the step showed "Running" the whole time, so you could not see that the agent had not started it. On a joined server, the server must also be on the new version.
- When 1Password, Bitwarden or Proton Pass is already connected, an agent no longer shows a card to connect it again or says that it has no access. The agent now signs in with the logins that you share with dani-dex.
- Claude agents with the Natural response style follow the user's instruction files for status lines and progress updates. When the instruction file asks for no progress updates, the agent gives only the result, and the lines that remain use the user's reply language.
- Tell the user to load a local model with a larger context length when an OpenCode agent on a
  custom model with a window under 64,000 tokens cannot compact its chat. Before, the chat said
  that the chat was too long and to select a stronger model, also in a new chat.
- When a local script or an agent changes an agent's model with `dani-dex-cli` to a model of a provider that is not installed, dani-dex now refuses the change with the reason, such as "OpenCode is not installed.". Before, the change failed with only "internal error". For an agent on a server, the server must be on the new version.
- A message with many large photos now reaches OpenCode and other ACP agents. Before, a batch such
  as 10 photos of 5 MB stopped the agent, and the chat showed only "ACP connection closed". Now
  dani-dex makes large photos smaller before it sends them, and when a message has more photos than
  the agent can take at once, the agent gets the other photos as files that it can open.
- When an agent waits for a long job or a later event, the chat no longer shows an error that the agent ended the turn with no answer. The agent also tells you in one sentence what it waits for.
- An OpenRouter, DeepSeek, Inception or Pi agent that ended its turn with no answer no longer shows a
  completed turn with a blank reply and no reason. This happened, for example, when a model sent
  only its reasoning. When the agent did nothing, the chat now says that the provider ended the turn
  with no answer, and a backup model takes the message when the agent has one. When the agent did
  some steps, a notice asks you to check what the agent did before you send the same request again.
  In a channel, the task shows the channel's no-answer text. On a joined server, the server must
  also be on this version.
- When you correct a folder path, an account or a deadline in the chat, the agent now also updates the routine that uses it, and tells you. Before, the routine kept the old value and its next runs repeated it.
- The desktop app no longer shows the "write EPIPE" error window again and again when the program
  that started it stops. Before, each log line after that showed the error window.
- On Windows, a new revision of an installed skill now replaces the old one when a security tool holds
  the agent's skill folder. Before, the update failed with "EPERM: operation not permitted, rename"
  and the agent kept the old revision.
- When a Grok agent finishes a plan, the chat now shows the plan with Approve and Stop planning, and you can write what to change. Before, no approval showed, the agent stayed in plan mode, and it could not edit files. When the agent runs on a server, the server must also be on this version.
- A Gemini (Antigravity) routine run with nothing to report now ends in one step and leaves no text in
  the chat. Before, Antigravity CLI 1.5.14 refused the empty answer, so the agent tried again and its
  extra reply, such as "No updates.", stayed in the run. When the agent runs on a joined server, the
  server must also be on the new version.
- When Google must verify the account of a Gemini agent, the error shows the **Verify account** button again. Google now sends its verification page at a new address, and dani-dex did not find it.
- When Codex on your computer sends its requests to a model provider other than OpenAI, dani-dex no
  longer shows your ChatGPT plan usage for it. Before, it showed "Using credits" and "Usage limit
  reached" warnings from your ChatGPT account, also when that account did not pay for the requests.
- Let agents add and change MCP servers, and keep answering messages, when one old saved chat session
  names a provider that dani-dex does not know. Before, each MCP server change and each message to that
  agent failed with "Invalid provider column."
- An Antigravity agent could not use an MCP server when Antigravity's own MCP settings also had a
  server with the same name, such as Parallel. Each call failed with "tool … is not enabled for
  server …", and the agent used its built-in web search instead. Now the agent calls the server that
  you added in dani-dex.
- A new Slack, Discord, Telegram or WhatsApp Orchestrator that you add on a joined server uses a provider that is ready. Before, it could use an outdated or not installed provider, and every message in the channel failed.
- After your computer wakes from sleep, a joined server that lost its connection connects again in about 15 seconds. Before, the server could show as disconnected for a long time, until the old connection failed by itself.
- When a Claude agent goes back to a model that is at its own limit, the agent now moves to its next backup model. Before, Claude Code refused the model change with "API error: 429 … · model not changed", and each new message failed with this error until you selected another model by hand. Agents with no backup model still show the error. For an agent on a joined server, the server must also be on the new version.
- With Pool accounts on, an agent that moved to its backup model goes back to its own model on another ready account of the pool. Before, it waited for the account that failed, which could take days, or never happened when that account did not offer the model.
- On Linux, a Claude agent with Workspace only access now also tells you why its commands fail when the
  Claude sandbox cannot mount its process list, for example in some containers, and asks you to choose
  Full access or another provider. Before, each command failed with a technical `bwrap` error and the
  app did not say what to do. On a joined server, the server must also be on the new version.
- Git commands work again in custom agents that hide environment variables with secret-like names. Before, all git commands of these agents failed with "missing config key GIT_CONFIG_KEY_0" when GitHub was connected.
- A Gemini (Antigravity) agent with many MCP tools can use the browser and its other dani-dex tools
  again. Before, Gemini sometimes refused calls such as clicking, typing, file uploads or a sign-in
  takeover as "not enabled", and only a switch to another model helped. On a joined server, the
  server must also be on the new version.
- When ChatGPT does not open an existing chat in time, the message that did not start now tells you what happened and to restart ChatGPT on the Providers page. Before, it showed only "Codex request timed out: thread/resume". A joined server shows the new text when the server is also on this version.
- On Windows, when security software or a device policy stops dani-dex from starting Windows PowerShell, an update now says that dani-dex could not verify it and that you can download dani-dex from dani.danlab.dev/download. Before, it said "Could not download the update. Try again.", and each new try failed again.
- When a Claude account cannot use the agent's model (Claude says "There's an issue with the selected model … you may not have access to it"), the agent now tries the same model on the other accounts of the pool. When no other account is ready, it moves to its next backup model. dani-dex does not try that model on that account again until you choose the model again, the account signs in again, or the app restarts. Before, each message failed with this error until you changed the account or the model by hand. Agents with no other pool account and no backup model still show the error. For an agent on a joined server, the server must also be on the new version.
- When you select Compact context and a Pi agent has nothing new to compact, the compaction now
  completes. Before, each Pi agent showed "Nothing to compact (session too small)" or "Already
  compacted" as an error, and after the second try dani-dex said that two compactions failed and
  stopped automatic compaction. On a joined server, the server must also be on the new version.
- An update or restart that waits until the agents are idle no longer waits for an agent's messages and routine runs that cannot start because the provider usage limit is reached. These messages and runs stay in the agent's queue and start after the limit resets. Before, the restart waited until the limit reset, sometimes for hours. On a joined server, the server must also be on the new version.
- A Gemini chat no longer stops working when Google refuses an image in its history with "the file or media data is empty, corrupted, or malformed". Before, each new message in that chat, also a text-only message from a teammate, failed with the same 400 error. dani-dex now starts a new session with the chat history and sends the message again, as it does for "Unable to process input image".
- Keep a message from you or from another agent that reaches an OpenCode or custom ACP agent while
  its turn ends. Before, dani-dex steered the message into the ending turn, and the agent did not
  read it: another agent got a "blocked" note and had to send it again, or the message was lost
  without a note. The message now waits in the queue and goes to the agent in its next turn.
- dani-dex now uses the proxy settings of the computer for its connection to the dani-dex service. Before, on a computer that connects to the internet through a proxy, "Link a Telegram chat" stopped after 15 seconds, and messages from Telegram, Slack, Discord, webhooks and GitHub did not arrive.
- A Kiro CLI custom agent on Kiro's default agent engine can change its model again. Before, each turn
  with a model other than "auto" stopped with "Method not found: session/set_config_option". You do
  not need to add `--agent-engine v3` to the command.
- A provider program such as OpenCode stays installed when it does not start in time after an update and no older copy is on the computer. Before, dani-dex removed the new copy, the provider showed "not downloaded", and routines failed until you downloaded it again.
- On Windows, when you open a chat or answer a question, its notifications now also leave the notification center, and the taskbar button no longer shows an unread notification. Before, a notification that you did not click in time stayed in the notification center.
- On macOS, a Kimi agent with "Workspace only" access now runs its commands, its file changes in the workspace and its dani-dex tools without an approval card, as other sandboxed agents do. Before, each of these actions waited for "Allow". At "Ask first", a Kimi approval card now shows "Run a command" with the command input, or "Change files" with the file, instead of "Grant permissions".
- A Devin agent's routine run with nothing to report no longer fails with "The model ended its turn
  without a response". This also applies to a teammate message that expects no reply: the turn now
  ends quietly. Other turns that end with no answer show the usual dani-dex message.
- When Google must verify the account of a Gemini agent, but Gemini stops with only a general error, dani-dex now asks Google about the account. If Google needs a verification, the error says so and shows the **Verify account** button. Before, the error told you to send the message again or to choose another model.
- Keep a browser takeover card open when the agent stops waiting for it. Before, the card closed and
  the sign-in stopped when a custom agent ended the tool call early. Now you can finish in the tab,
  and the agent gets the result as your next message.
- An agent now reacts to a teammate's message that needs no answer when the message arrives while the agent ends a quiet turn. Before, the message joined that turn and the agent never acted on it. The message now waits and runs in a turn of its own right after. On a joined server, the server must also be on this version.
- A Pi agent's shell step now shows the name of the program that it runs, for example "Running the AfterFX.exe command…", and the step history keeps the command. Before, each bash or PowerShell step showed only "Running a command…", so you could not see which command took a long time. A command that starts with a quoted program path, such as `& 'C:\Program Files\…\app.exe'`, also shows the right program name now.
- On Linux, when dani-dex renders on the CPU, the agents' browser now keeps WebGL. Sites such as CapCut and
  the Figma editor open again. Before, they showed an "unsupported browser" or "unsupported device" page.
- A routine or your own chat can read a Slack, Discord, Telegram or WhatsApp channel again when the agent first uses wrong names for the connection or the channel. Before, dani-dex told the agent that it could read a channel only while it answered a chat-app message, so the agent stopped trying.
- An agent that waits for a teammate no longer writes "still waiting" again and again. Before, when you asked for news, or a later turn came for the same work, dani-dex continued the agent automatically while the teammate still worked, also after the teammate sent a short note such as "it runs in the background". Now the agent waits until the teammate's result comes. On a joined server, the server must also be on this version.
- Many custom agents no longer slow down or freeze the computer after one custom agent process stops. Before, a custom agent process that ran no chat could restart all custom agents. Each start then read old chats again and left one agent process running for each agent, which used all the memory on some computers.
- Publish an agent that has a skill with many braces, brackets or links, such as a skill with code
  examples. Before, the publish stopped and asked you to remove a secret or an email address from
  the skill, also when the skill had none.
- Saving and listing local skills works again when the skill library folder is a link to another folder, such as a folder in Dropbox. Before, each saved skill showed as unreadable and each new skill failed with "Skill paths cannot contain symbolic links."
- On macOS, the agent dock no longer makes dani-dex and the whole computer slow. Its window could resize many times each second, also when nobody used it.
- When a local model server refuses a chat that does not fit its context window and says that the prompt leaves no room for generation, dani-dex now tells you to make the context window in dani-dex the same as on the server, or to load a larger one. Before, the chat showed only "Internal error" and the server's technical text.
- A Claude agent keeps its running background commands and subagents when you add or turn on an MCP server, sign in to one, give an agent access to one, or when dani-dex installs a tool runtime. Before, these changes stopped the background work at once, and the agent did not report back. The agent gets the new MCP servers in its first chat turn after its background work ends. Removing a server, turning it off, signing out or taking access away still applies at once.
- The result of a workflow step with answer fields shows each field on its own row, with normal paragraph breaks. Before, the result showed one line of raw JSON with `\n` in place of each line break. "Copy result" still copies the raw JSON.
- On Hyprland, where Computer Use cannot type or click in other apps, the agent now stops after the first refused try instead of trying again, and it does not show the driver's error text. It tells you in one plain sentence that it cannot type or click in apps on this desktop, and that it can still read windows and take screenshots. A joined server must also be on the new version for this.
- With the Classic response style, when an agent wrote a text, such as a draft, and then asked you a question about it, the text went back into the closed steps of the turn after you answered. In a channel, the text did not show above the question at all. Now the text stays above the question, also after your answer, in channels and in threads.
- Show each answer of a channel member one time. Before, with the Natural response style, the short
  line that a member wrote before it posted its answer showed as a message above the answer, and
  often held the same answer. That line is now in the steps of the turn. This works for Claude,
  Codex and OpenCode members. When your agents run on a server, the server must also be on the new
  version.
- The trace of an agent turn showed a "Tokens" total that included cache reads. Each model call reads
  the saved conversation again, so a short task could show more than a million tokens. "Tokens" now
  counts only the new tokens, as the Usage tab does, and "Cached input" shows the cache reads. The
  cost does not change. Turns from before this version show the total as before.
- When Cursor or another agent CLI stops while it answers, the chat now says that it stopped before
  it answered, and tells you to send the message again. Before, it showed only "ACP connection
  closed" (#7185).
- You can open all archived threads of an agent again. Before, the thread list showed at most 50
  threads of an agent, and older archived threads showed nowhere, but their messages were still
  saved. Click "All threads", open "Archived", then click "Show older threads" to see more. On a
  joined server and in the web app, the server must also be on this version (#7204).
- The Vault card window saves the expiry when you type it as `05-28`, `05.28`, `05 28`, `0528`, or
  with full-width digits, not only as `05/28`. When the window still cannot read the expiry, the
  Expiry field tells you to type the month and year as MM/YY, so the disabled Save button is no
  longer a mystery.
- Save or Update on a skill suggestion in the chat no longer shows a spinner for minutes while the agent works and then leaves the skill unchanged. When the skill cannot be saved at that time, an error message now says so, and you can press the button again when the agent finishes its work.
- Show what went wrong when a Gemini agent (Antigravity) stops with "Agent execution terminated due to error." dani-dex now finds the cause in the Gemini CLI's own log. A refused API key, a rate limit or a model that is not available now gives its own message and the next step. Another error says in plain words that Gemini stopped, and that you can send the message again or choose another model or provider. Before, the chat showed only the CLI's text, and reinstalling Gemini did not help.
- When the date or time on the computer that runs dani-dex is wrong, the chat now says so and tells
  you to correct the date and time. Before, the agent did not reply and the chat showed only
  "Internal error: CERT_NOT_YET_VALID: certificate is not yet valid".
- An open wait that a routine woke, and that the next run wakes again, no longer shows a red
  failure cross in "Open waits". Before, the card made an active follow-up look like it failed.
- On macOS, a command that an agent runs can now ask for access to Calendar and Reminders. Before, macOS refused the access with no prompt, and dani-dex did not show in System Settings › Privacy & Security › Calendars or Reminders, so you could not allow it. Now macOS asks you once, and you can change your choice later in System Settings.
- A custom provider now accepts a model ID that has `@` or other punctuation, such as the
  `@cf/openai/gpt-oss-120b` models of Cloudflare Workers AI. Before, the form refused these IDs, so
  you could not use these models. For a custom provider on a joined server, the server must also be
  on the new version.
- A working agent with a flat avatar breathes again in the sidebar, the pinned agents and the voice
  pill. Before, its avatar stayed still and only its small face changed, so it looked idle.
- Keep the continuous integration checks honest: the content images render with the current
  renderer, the documentation links point at real pages, and the messaging and Signal end-to-end
  tests follow the dani-dex names and headers.
- Show the phones list in Mobile Connect instead of an error.
- Make the permanent link in Mobile Connect work.
- Fix the Intel Mac app. Before, it was built next to the Apple silicon app and had the wrong parts, so Computer Use did not work. Each Mac type now builds on its own machine, and the update feed lists both.
- Catalog check now passes: removed unused translation keys and fixed key order across locales.
- Tidied an optional check in the account worker.
- KiloCode free models now show in the model picker before the runtime is downloaded, with a note that the runtime is needed.
- Billing no longer shows an account service error under Other servers.
- The KiloCode tab lists the full set of free models before the runtime is downloaded.
- The production deploy and status page workflows wait for their settings instead of failing on every push.
- Publish the Mac disk images under the names the update feed lists, so none of its links return 404.
- Keep the style check from failing on the standalone computer-use scripts in `gateway/`, so the main branch check is green again.
- Agents can click, type and scroll in a Chrome tab that is not in front. Before, each action stopped after 20 seconds with "The tab did not answer in time".
- The agent browser now sends key numbers for function and modifier keys.
- The desktop release job now finds the Linux x64 AppImage by the name the build gives it.
- Record the released database schema for 0.81.2 so the schema check passes.
- The CI run no longer calls a Gemini usage script that no longer exists.
- Updates on a Mac that has no Developer ID signature now download. The update check did not hand the download a token, so every download failed right away.
- Raise the app version to 0.81.3 so installed apps see the fix in the update feed.
- Email sign-in codes now have the 8 characters the apps ask for. The service sent 6 digits, which the apps could not accept.
- Fixed a type error in the Skills catalog builder so the build check passes again.
- Fixes and improvements to the app information shown in the installer and on the website.
- Removed an unused automated review workflow.
- Removed old planning notes and two unused workflows.
- Phones on mobile networks can reach the computer again in Mobile Connect. The relay now hands
  phones relayed network paths, not only direct ones, which mobile carriers often block.
- The provider picker no longer shows the old upstream harness name; the bundled harness presents as Dani everywhere in the UI.
- The provider rail tooltip shows just the provider name instead of repeating the panel's version line.
- An empty provider model list now offers an "Open settings" button that goes straight to the provider settings page instead of a dead-end note about an admin.
- An invitation is no longer revoked when its email cannot be delivered. The invitation stays active and the result is marked as not emailed, so the link can be copied and shared directly or the invitation sent again.
- Single-use server invitations now keep the 24 hour lifetime the Members page promises when the server publishes through the account service; the app passes the lifetime through instead of taking the service default.
- A provider that runs through an endpoint now lists the endpoint models on its own page in the model picker, and its settings page says to add an endpoint when it has none.
- Agent avatar settings now offer only image upload and color. The shape and eyes pickers are gone, because they never changed how the agent looked in the chat list.
- The Gradium spoken-replies model now reads "Gradium Text to Speech" instead of "Gradium Gradium".
- The contributing guide now names the real clone folder, and the test config no longer includes a mobile test path that lives in another repository.
- Cleared the remaining lint warnings: useless continue and template-literal issues in scripts, broad object parameter types in tests and the browser extension typings, and indexOf usage in the usage formatter.
- Keep a server invitation when its email fails to send, and flag it so the invitation link can be
  copied or shared another way. Before, the invitation was silently deleted when the email failed.
- Agent avatars in the notification settings list now show the colour chosen in the agent's settings instead of the default one.
- Keep the chosen avatar colour of an agent when the browser dock shows it.
- A new custom provider now starts on Hermes when it is ready, then Open Instinct, instead of OpenCode.
- Only Chief wears the crown. New agents no longer default to the purple king.
- The logo at the top left of the Windows and Linux window is back to its normal size.
- Fix phones that could not sign in to a computer. The sign-in service sent the session expiry in the wrong unit, so the computer closed the connection during sign-in.
- The Marketplace on the phone no longer spins forever: the skill and agent catalog can be read without signing in again.
- An agent in the sidebar and lists now shows the colour picked in its settings instead of the default one.
- The custom server form now shows a neutral example command.
- An agent now shows the same colour on desktop and on the phone. Agents without a picked colour used to get a different automatic colour on each.
- Agents make a restore point before discarding uncommitted changes, so a discard can be undone.
- Computer use now identifies the element it is acting on, so an action lands on the control that was read rather than on whatever moved into its place.
- A click or keystroke that Chromium refuses in the background is retried once in the foreground, and the result says when focus was taken instead of leaving it to be inferred.
- A stale element reference now reports itself as stale rather than as a failed action.
- A working agent can now read what a field on screen actually holds. Before, a text field came
  back with no value at all, so date entry, date pickers and search boxes were unreachable: the
  agent could click them but never see what they contained.
- A big page is now addressable by name. Before, a page with many fields was cut off before the
  first one, so nothing on it could be clicked; now the fields the agent needs are kept.
- A driver refusal no longer ends the run. The agent is told what was refused and tries again,
  instead of the whole run dying on a window that would not take input.
- Tool calling now works on the hosted free route. The app's loopback proxy used to rebuild every
  request as `{messages, model}` and drop the tool schema, and the account service's free-chat
  handler only ever answered with text, so a tool call could never leave the app. Both now carry
  the schema, the call and the tool result in both directions, streamed and not.
- Agents start useful work on ordinary requests such as earning money, signing up for a service, or finding a file. If an action needs access or approval, they can complete the other parts and explain what is still needed.
- Dani and Hermes now handle back-to-back queued messages in one follow-up turn, in order. Before,
  each message started a separate turn. Joined servers also need this update.
- When Hermes rejects a message sent to the active turn because the session is busy, the message
  returns to the queue. Before, the rejection could fail the active turn.
- Recent Hermes versions installed from source can share one ACP process across chats. Before,
  those installs could start a separate process for each chat.
- Connect gateway desktop tools to the running Computer Use driver and keep window element tokens valid between calls.
- Keep tool discovery available on the Dani free model when the tool list exceeds its size limit.
- Tell the Dani free model how to find desktop tools and use text-based window elements when Computer Use is available.
- Keep the current task in long Computer Use tool loops and show launchable apps first on Linux.
- Show core desktop tools directly to Dani when Hermes lists Computer Use in its tool catalog. Keep related reads and actions in the same driver session.
- Show and clear an agent's goal without starting its model. Keep new goal instructions out of a running model turn.
- Keep a Slack thread reply that arrives while dani-dex is still setting up the conversation from the first mention.
- Connect Slack and deliver thread events through the account service used by the packaged Dani app.
- Record a workflow from the composer on macOS or Linux X11, then use that recording to draft a skill or repeat the workflow. Typed values are not stored.
- Save accessibility snapshots alongside desktop actions, using the active application on Linux X11 so panels such as KDE Plasma's don't obscure the recording.
- The model picker, agent settings, and desktop teaching controls now show the selected language instead of English where translations were missing.
- Dani and Hermes agents get their tools again. Before, the app told them they had no tools, so
  they said they could not do a task that a tool could do.
- A message sent while an agent works now reaches the agent as it was written. Before, a long
  instruction was put in front of it.
- The agent's taught-workflow tools load again outside the desktop window.
- Model 1 answers long questions again. Before, it could spend its whole answer budget thinking and
  come back empty, so the turn fell back to the slow model or said the free route was busy.
- The free route takes the 100 tools the app sends, so a turn with computer use turned on is no longer
  refused.
- Pass computer-use screenshots through the hosted proxy for Dani One and Dani Two.
- Record accessibility actions and screen snapshots with Teach Desktop in supported Linux Wayland apps. Keep actions that arrive while the recording stops.
- The Distribution chat starts with a short request instead of internal agent instructions.
- Bulk skill import no longer stops at 200 folders. Settings lists entries that could not be
  imported, and skill discovery includes skills beyond the old limit.
- Marketplace skill routing now runs on the default Dani route (`dani` and `hermes`) and on steered user turns. `routeCarriesTools` now returns `true` to match the hosted free-route proxy and worker, `delivery-content` includes the routed skill instruction with a direct-answer note so the model answers the request instead of acknowledging the router, and `AgentService` falls back to the skill slug when a catalog skill identifier contains path separators or exceeds the conversation event length limit.
- Dani Model 2 tries the next cloud provider if one fails. Older apps that use the free chat route also use this pool.
- When you send a new message to a Dani agent while it is still replying, the reply in progress stops and the agent answers your new message, instead of making it wait in a queue.
- A window with many agents no longer keeps the processor busy while nothing happens. The pictures of
  agents below the visible part of the sidebar kept their motion.
- The app now quits at once when the account service does not answer. Before, it could stay open in
  the background for up to 15 seconds, and a new start showed its window only after that.
- The first reply of Chief no longer shows three times on a new profile.
- A crew result no longer shows two times in the channel.
- An agent says its own name and role when you ask who it is.
- The check at the end of a goal has no tools, so it cannot change your files.
- A second new agent no longer starts with the name and face of the Chief of Staff.
- A click on the sign-in code starts at the first empty box.
- The desktop recording bar no longer covers the chat list.
- Search finds the newest 100 messages of each channel. Before, it did not find channel messages.
- Dani no longer runs a second, hidden skill review after long turns. It used many free requests and did not follow your Skill learning setting.
- Chats with Dani keep working when the app must use another port for the free model.
- A request to save a task as a skill goes to the skill creator, and agents are told not to change a skill that you installed.
- A second Dani Dex on one computer no longer sends its free requests through the first one and its account.
- The desktop of a hosted server finds its window theme.
- An agent can save a skill with the full path of its folder, and can call a tool by its exact name.
- An agent can use a tool when the model writes the tool name with a dot.
- The OSWorld improvement loop accepts the reports that the OSWorld benchmark writes by default. Before,
  each round ended as incomplete.
- Ask before a delete command that uses a full path, such as `/bin/rm`, and before Windows commands that
  delete files or stop programs.
- Put only the messages of the paired person in the Telegram inbox. Before, other people in the same group
  could reach the agent.
- Dani Free offers its models again. The free proxy lists them with a `~` in the id
  (`openrouter/~google/gemini-helium-latest`), and the app refused every one as an invalid model id,
  so the free route had nothing to pick and Model 1 could not answer. A model id may now carry a `~`
  after its first character.
- Dani Dex runs on Windows. It no longer refuses to start when another copy was left running, and a
  helper that stops on Windows now keeps the last action it captured instead of dropping it.

### Security

- A local script can no longer press a card button that only the owner or an admin can press, such
  as a confirm or danger button. An agent can run a local script, so before, it could approve its
  own card as if you had pressed the button.

## [0.85.2] - 2027-01-01

### Changed

- The build ships lean: 244.7 MB compressed against 282.4 MB, with idle memory and cold launch
  unchanged. The package says it is lean, so the app can turn first use on.

### Fixed

- The installer keeps its files under the home the process was given, and requires a per-profile state
  directory, so a second profile cannot adopt the first one's runtime.

## [0.85.1] - 2026-12-31

### Fixed

- Dani Free offers its models again. The free proxy lists them with a `~` in the id
  (`openrouter/~google/gemini-helium-latest`), and the app refused every one as an invalid model id,
  so the free route had nothing to pick and the model it selected never answered. A model id may now
  carry a `~` after its first character.
- A first launch prepares the harness dependency environment as its own run, with no provider-start
  timeout in front of it. It reports progress in the composer, shows a real error if it fails, points
  the build at Homebrew's openssl, and clears an abandoned install lock.

## [0.85.0] - 2026-12-30

### Added

- Each finished agent turn is saved on this computer, with secrets masked, so failures can be studied
  and fixed. The newest 500 turns are kept. Set `DANI_HARNESS_CAPTURE=0` to turn this off.

### Changed

- Ask before an agent saves a skill that it learned. Before, new installations saved it without a
  question. Your own choice in Server settings > Skill learning stays.
- In Automatic, ask before saving a skill from a chat that contains text from a web page, an app,
  another agent, or more than one person.
- Delete the saved record of a turn together with its message, thread, chat or agent.

### Fixed

- Windows: the 0.85.0 installer is built and held, because 17 tests fail in these files on Windows:
  `apps/dani-account/src/signal-hibernation.test.ts`, `apps/dani-account/src/slack.test.ts`,
  `src/backend/agent/skills/skill-router.test.ts` (7 tests), `src/backend/dani-dex-database.test.ts`,
  `src/backend/providers/hermes/hermes-auth-sync.test.ts`,
  `src/backend/providers/hermes/hermes-models.test.ts`,
  `src/backend/providers/hermes/hermes-settings.test.ts`,
  `src/main/computer-use/input-tap-service.test.ts`,
  `src/main/providers/hermes/hermes-harness-patch.test.ts` (3 tests),
  `src/main/providers/provider-runtime-failure-log.test.ts`. Windows users stay on 0.84.2 until they
  pass.
- Ask before a delete command that uses a full path, such as `/bin/rm`, and before Windows commands
  that delete files or stop programs.
- Put only the messages of the paired person in the Telegram inbox. Before, other people in the same
  group could reach the agent.
- The last places that showed the old name now show Dani Dex, including the article pictures.

## [0.84.2] - 2026-12-27

### Changed

- The message box of the Threads page has the same controls as the message box of a chat: add files,
  use a skill, choose the mode, the model and the effort, work in a folder, and connect apps. The
  controls show and change the agent that you pick there. An unsent text stays when you leave the
  page, and each server keeps its own. When you close the Marketplace after "Connect apps", the
  Threads page opens again.
- The foot of the icon rail has two buttons: your account and the server. Settings, Help, Send
  feedback and Sign out are in the account menu, and Marketplace and the usage ring are in the top
  group.
- Autopilot tells you in plain words what to set up.
- The Mac installer window shows the steps to open Dani Dex when macOS says "Not Opened".

### Fixed

- The Mac download page no longer says that Apple notarized the app.

## [0.84.1] - 2026-12-26

### Added

- OpenCode and KiloCode are in the model menu again, with their free models. An agent can use one of
  them directly.
- The card that asks you to share Dani Dex is back. It has X and LinkedIn.

### Changed

- The free Dani model has the name Model 1 again.
- Error messages no longer show codes, such as `auth/http/429/rate_limited` or `HTTP 503`. They say in
  plain words what happened and what to do.
- When you ask for too many sign-in codes, the app shows a calm message and the time to wait.

### Fixed

- The free OpenCode and KiloCode lists no longer show models that stopped.

## [0.84.0] - 2026-12-26

### Added

- One message can put a team of agents on the screen at the same time. When some of the agents have
  Computer Use off, the agent that leads the work asks you on one card. The card names each agent.
  Before, you opened the settings of each agent.

### Fixed

- File sizes no longer show 1024 KB or 1000 KB. They change to the next unit.
- Times in a spreadsheet preview no longer show one second early.
- A step of 59.7 seconds in a trace shows as 1m 0s, not 60s.
- The status page shows 100% only when the uptime is 100%.

## [0.83.0] - 2026-12-26

### Added

- Each agent that uses the computer now has its own cursor, with the name and the color of the
  agent. Two or more agents can work at the same time, and you see which agent acts and where. A
  cursor stays while its agent works and leaves when the agent stops.
- The cursor now also shows where an agent clicks when the agent chooses a button by its number and
  not by a point.

### Changed

- Agents can no longer click, type, scroll or drag in the windows of Dani Dex. An agent that tries
  gets a refusal, so an agent cannot press Allow on an approval card.
- Each agent has its own connection to Computer Use. Codex chats that you started before this update
  restart their session one time.

## [0.82.0] - 2026-12-25

### Added

- The Marketplace shows all Composio apps by category. Search finds an app, and Connect opens its
  sign-in page.
- Settings, Updates has a Beta track. Beta gives you new features before other users get them. The
  default is Stable.
- The first setup asks what you want help with and starts the crew for it. It can also open the
  import of what ChatGPT, Claude, Grok Bot or Instinct knows about you.
- Type `/` at the start of a message to an agent on this computer to choose `/goal`.
- Type `/autopilot` and a job. Autopilot does the job in the background with any app that you
  connected on the Apps page. It keeps its progress when the app or the computer stops. The mode of
  the agent decides what waits for you.
- The mode menu next to the message box has five modes: Plan, Request approval, Approve for me, YOLO
  and Full access. Each has its own icon and one line that says what it does. An agent of a provider
  other than Dani, Hermes or Claude has two modes: Request approval and Full access.
- YOLO is a mode of its own, in yellow. The agent runs commands and changes files without asking,
  and still asks before it acts in a connected app. Full access, in red, bypasses all permissions,
  also in connected apps. Each of the two asks you to confirm.
- Autopilot is part of every installer: Mac, Windows and Linux.
- Each turn in an agent chat has one line above the answer. It shows the current step, the number of
  steps and the time, with a small moving icon for the kind of work. Click the line to see the steps.
- The plan card numbers its steps, shows a timer on the step that runs, and keeps the time of each
  step. When a turn stops or fails, "Continue from here" asks the agent to go on from that step.
- The approval card shows which agent asks, the full command, and how many more requests wait. Deny,
  Always allow and Allow are on the card in the chat, threads, the agent dock and the browser island.
- While an agent works, the message box says if your next message steers the agent or goes next. A
  note that the agent got shows "Given to the agent", and the list of steps shows where it got it.
- An empty chat and a new thread have a row under the message box: a folder menu (pick a folder, add
  a new one, or choose No folder) and Connect apps with the logos of your apps.
- Settings open on a search field and a few task cards that show your current choices. "Changed by
  you" lists the settings that differ from their defaults.
- A small pill in the sidebar shows how many jobs run and how many requests need you. When you come
  back after 30 minutes or more, the card "While you were away" shows what finished, what failed and
  what needs you.
- The sidebar is one list. Its rows are New agent, Marketplace, Threads and More, then your agents.
  The agent that you chose shows its threads below it. The older form with the icon rail is in
  Settings, Appearance.
- More holds Workflows, Schedule, Library, CRM and Providers. Pin a page there to keep it as a row.
- Your name is at the foot of the sidebar. Click it for Settings, Usage, Help, Send feedback and
  Sign out.
- One ring next to your name shows the limit that is nearest to its end. Click the ring to see all
  limits.

### Changed

- The dark theme is black, and its text is white. Your messages keep the color of the agent, with
  white text.
- Settings, Providers shows Claude and ChatGPT, so you can add an API key there before you connect
  an account.
- After you launch a starter crew, the app opens the channel of the crew.
- A new agent starts in Request approval mode, so it asks before it changes files or runs commands. A copy of an agent keeps the mode of the agent that you copied.
- The message box stays open while Dani starts. A message that you send then goes out when Dani is ready.
- When Autopilot is not set up, its answer is a card with a Set up Autopilot button that opens the settings place you need.
- A short request that an agent answers in a few steps no longer gets a second, hidden check. The answer ends sooner.
- Agents have one way to connect apps: the connect card.
- An answer shows while the agent writes it, for Claude and ChatGPT agents. Text that already stands
  in an answer does not change.
- Agent answers are plain text. Only your own messages have a bubble. Menus and dialogs stand out
  from the page, and previews, times and descriptions are quieter.
- Settings and the Marketplace open as a card in the centre of the window. Close the card with
  Escape, its close button or a click outside.
- Usage is an entry of Settings. It starts with all limits and your credits.
- Workflows, Library and CRM are in More now, unless you changed their pins before.
- Credits is hidden in the sidebar for now. Right-click the sidebar and choose Show Credits to bring
  it back. If you are a member of a server and chose "Don't ask again" for credits, the switch that
  turns the question on again is there too.
- The model picker is in the message box, next to the send button.
- App logos come from Composio in the Marketplace, on cards, in workflow steps and under the message
  box. An app that Composio has no logo for shows its own icon.
- The sign-in screens have a new look with the Dani Dex character.
- When you send a message, it moves near the top of the chat and the answer grows under it.
- Empty pages say in plain words what is there and what to do next. The card that asked you to share
  or follow is gone, and the Help menu has no Discord item.
- Scroll bars are thin and rounded on Windows, macOS and Linux.
- A link in an answer shows the site that it opens. An answer with two or more links lists them
  above its text.

### Fixed

- An app sign-in finishes on a slow network. Before, a slow address lookup could stop it after you
  approved it.
- The free model answers your question in the first message of a chat. Before, a long first message
  lost its end, which is where your question is.
- On a Mac, an update that is paused or goes to a part of the users first is no longer offered to
  all users.
- Settings, Providers shows the progress of the Dani download and lets you start it again when it
  stops. The first download step also tries again by itself after a short network failure.
- The sidebar shows the answers to `/goal` as the last message of an agent.
- Some gaps, text sizes and colors that used an undefined design token are correct again, most of
  all on the first screen after sign-in.
- Search shows Ctrl and not the Mac command key on Windows and Linux.
- The model picker shows the Claude and ChatGPT models again. An agent can use the Claude account of this computer.
- The Apps page shows your connected apps at the top.
- The message box shows a slash command in color.
- An agent of Dani, Hermes or Claude also asks before it acts when your message tells it to ask
  first.
- An agent shows your app connections in one card. Connect one app or all of them there. Dani Dex
  opens each sign-in, waits for it, and tells the agent to continue.
- The first setup of Dani shows its real progress. Before, the number did not move during the longest download.
- Autopilot continues a job at the time that it planned.
- Autopilot stops a costly run early and continues in a new run. It waits longer between runs when a job does not move.
- Plan, Request approval and Approve for me check each call when an agent sends many calls together.
- Autopilot finds Dani immediately after the first setup.
- The chat shows rows that have a | between the cells as a table, also when the agent did not write a full Markdown table.
- The Allow and Deny buttons of an approval stay in view when the chat is long or you read older messages.
- An approval no longer shows the text `mcp_unknown {}`. A call that names no tool, or that has text that is not valid JSON, goes back to the agent with the reason.
- In an older chat, an agent that tries the connection tool of the engine is sent to the connect card.
- The chat moves down to an approval when it appears.
- A crew channel no longer asks who must answer when your message starts with the names, as in "Sales and Growth:".
- Dani starts its agents without a wait for each picture in the window.
- The window shows new messages and the state of Dani while a picture in the open chat still loads.
- After an app update, Dani gets the same improvements as a new install. Repair also brings the Dani
  runtime up to date.
- When you stop a Claude agent, the text that you already saw stays in the chat.
- A step that you deny, or a command that ends with an error code, no longer reads as a failed step
  while the agent works.
- Escape on a page no longer closes the new agent form below it.
- The first-run page says when your crew starts on your connected Claude or ChatGPT account and not
  on free models.
- On Linux, Autopilot no longer needs OpenSSL on the computer.
- Connect apps under the message box opens only the list of your apps. It does not start a sign-in.
- A command in an answer is no longer shown as a link to a file.
- The form for a new agent starts on an account that can run an agent.
- The empty Threads page no longer shows sample rows.
- The note that asks for a star no longer shows above a dialog.
- "N connected" counts only the accounts that can run an agent.
- Screen readers get the name of the card for Settings and for the Marketplace.
- The small usage card shows the most used limit of each account, also for accounts with model
  groups and for Cursor plans.

## [0.81.11] - 2026-12-15

### Added

- AgentMail signup now claims the inbox: the app asks for the user's email with its own form cards, sends the 6-digit code and verifies it, so a new inbox can receive mail from other senders.
- An unclaimed or unverified AgentMail inbox says so, and an empty list is never reported as "no messages".
- Creating an agent says why it is waiting when its provider cannot run yet.
- The landing site serves the download paths the outreach mail and the README already use.
- The packaged app carries the pinned prebuilt Hermes manifest, and a provider reload no longer kills a running install.

### Changed

- The SignalRoom hibernates when idle, so idle rooms stop billing duration.
- Money is read as the page printed it, never guessed into another currency.
- The language flags are drawn by the app instead of asking the system for a glyph.
- Context import sends one prompt per source.
- A running Dani/Hermes turn is redirected when a new message arrives in steer mode.

### Fixed

- A message sent into a running turn is answered in that turn instead of being dropped.
- A busy model route retries and falls back to the other pool, and a route answer for a caller that has left is logged rather than lost.
- An installer stage whose process is gone no longer waits forever, and a running stage counts as busy so a reload cannot kill it.
- browser_select verifies custom dropdowns instead of reporting a false success.
- A withdrawn DONE claim counts as withdrawn rather than as a false success.
- The startup preference loads moved out of index.ts, which shortens cold start.

The seven red E2E steps at 0.81.10 were test debt, not product failures. It is worth writing down, because the next person to see a red E2E on this repository should not spend a day deciding whether the product is broken.

- Test debt, ACP instructions once: the test demanded a sentence that 77e53e7f had replaced. It now checks the current wording.
- Test debt, skill router: the test asserted the router note was absent from the turn, which is the opposite of what agent-service does by design. It now checks the note is present exactly when a skill was routed.
- Test debt, turn input: a racy assertion. The product keeps a message sent mid-turn on both paths and answers it in the turn, and the test now accepts either sound outcome.
- Test debt, routine session: the fake agent never reported token usage, so there was never anything to record.
- Test debt, routine failure report and memory review: written against a planner that the fixture sweep retired.
- Test debt, Antigravity steer: the fake provider exited 1, and the two provider fixtures the test installs by name were missing. They are restored.

## [0.81.10] - 2026-12-11

### Added

- Computer use: read a field the way a person does, so a value that is on screen but not in the accessibility text can still be read (#193).
- Seven go-to-market skills in the marketplace catalog (#207).
