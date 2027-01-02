Dani Dex — WhatsApp-first execution and calling
WhatsApp should become a primary interface for Dani Dex, not just another messaging integration. A client should be able to operate Dani without opening the desktop application.

I've reviewed Perisclaw's public documentation and cloned the actual Dani Dex repository at commit 97b11cc.
1. Perisclaw vs. Dani Dex
The good news is that Dani Dex already has a substantial WhatsApp foundation. We do not need to build another WhatsApp client from scratch.
Capability	Perisclaw	Dani Dex
Link existing WhatsApp number	Yes	Implemented
Self-chat assistant	Yes	Implemented
Group conversation integration	Yes	Implemented
/claw-style invocation	Yes	Needs work
Multiple agents executing tasks	Supported	Implemented
WhatsApp voice notes	Yes	Audio ingestion exists
Chat history and search	Yes	90-day local archive
Scheduled messages and routines	Yes	Partial foundation
Autonomous long-running missions	Yes	Needs orchestration
Real desktop computer control	Browser automation	Core Dani capability
Outbound AI telephone calls	Not confirmed	Missing
Perisclaw already supports persistent missions, recurring automations, connected apps, conversation search and contextual commands. These are the main capabilities worth targeting. 

docs.perisclaw.com+2

2. Features to prioritize for WhatsApp
Priority	Execution capability
P0	Control desktop applications, browsers and files from WhatsApp
P0	Execute instructions received through voice notes
P0	Make real telephone calls using AI agents
P0	Approve, reject and stop agent actions remotely
P1	Search and understand permitted WhatsApp conversations
P1	Track commitments, deadlines and follow-ups
P1	Execute long-running autonomous missions
P1	Schedule messages, meetings and recurring tasks
P1	Generate and return reports, documents and spreadsheets
P2	Execute workflows across CRM, Gmail, Calendar, Drive and other apps
3. Actual calling agent architecture
WhatsApp


Dani Dex Desktop



Dani Orchestrator
Call objective · Permissions · Approval
Voice Agent Runtime

LiveKit Agents / Cartesia Managed Agents
Cartesia STT/TTS
Fish Audio STT/TTS
Configurable LLM


SIP / Telephony Provider

Recipient's phone number

Call outcome, transcript and follow-up actions return to Dani.
Use our existing grants
Provider	Purpose
LiveKit	Real-time voice infrastructure and SIP calling
Cartesia	Low-latency speech and managed calling agents
Fish Audio	Alternative speech recognition and generation
Other granted providers	Configurable voice and model alternatives
SIP carrier	Actual connection to telephone numbers
LiveKit supports outbound telephone calls through SIP trunks, and Fish Audio has a native LiveKit integration. 

LiveKit Documentation+1

My recommendation: use Cartesia Managed Agents for the first live calling demo, then LiveKit as the long-term provider-independent voice infrastructure.

We need to verify whether your grants cover telephone calls, rather than only speech API credits. Cartesia bills managed calling separately from standard speech credits. 

Cartesia Docs

4. Implementation completed so far
I've made an initial implementation against the actual Dani Dex source code.
- Added /dani invocation from the owner's permitted WhatsApp groups.
- Added a Cartesia outbound telephone-call adapter.
- Added phone-number validation, call-duration limits and call-status retrieval.
- Added a live-call smoke-test script.
- Added an engineering roadmap inside the repository.
Validation
- Passed
   Nine simulated WhatsApp routing cases.
- Passed
   Cartesia simulated calling and status checks.
- Passed
   Node project typecheck.
- Passed
   Changed-file lint checks.
Code: dani-dex-whatsapp-calling.patch

Apply it from the repository root:
git apply dani-dex-whatsapp-calling.patch


The changes are local and have not been pushed to GitHub. The desktop calling UI, LiveKit worker, live provider verification and full Perisclaw feature parity are still pending. No real phone call was placed.

One important production concern: Dani's existing WhatsApp client uses an unofficial linked-device implementation. Meta also restricts certain general-purpose AI assistants on its official business platform. Given that most of your clients will rely on WhatsApp, we need to resolve platform eligibility before scaling. 

whatsapp.com

The end goal: a client sends Dani a WhatsApp message or voice note, Dani operates their computer, calls people, coordinates work, and returns the completed result — all without the client opening Dani Dex.

