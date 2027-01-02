# WhatsApp-first execution and outbound calls

Audited against Dani Dex commit `97b11cc21a5bf2c236ef0e29218faf4259271308` and Perisclaw's public documentation on 2027-01-02. Perisclaw's signed-in assistant and the team's provider grant balances were not tested.

## Current foundation

- `packages/whatsapp`: vendored linked-device client; QR and pairing code. Do not add a second WhatsApp client.
- `src/backend/messaging/whatsapp`: approved contacts and groups, read-only mode, encrypted device state, reconnection, replay and duplicate protection, text and files, own-post loop guard, orchestration.
- `src/backend/messaging/messaging-threads.ts`: agent delivery and contextual replies. The `fromOwner` prompt currently treats an owner direct message as private, so do not extend owner commands to direct chats other than the confirmed self-chat without changing the authorization model.
- `src/backend/messaging/messaging-tools.ts`: place listing, per-place search and sending. Cross-place history is refused by `messaging-threads.ts` for external-chat turns, including owner self-chat. Do not remove the external-chat guard globally.
- `src/main/voice/voice-cloud-speech.ts` and `voice-cloud-dictation.ts`: existing Cartesia and Fish Audio speech APIs. These do not dial a telephone number.
- Existing routines and workflows can send their results to WhatsApp. The desktop host must be awake and connected. There is no initial full chat history sync; the archive retains received permitted messages for 90 days.

## Initial change

The owner of a personal linked number can send `/dani <request>` in a writable, explicitly allowed group. The command follows the existing group execution route. It does not grant self-chat privileges, turn on auto-replies, activate read-only groups, or send a reply outside the group. Other participants can still use the existing mention or reply path. The group answer is visible to members. The packet replay tests use the actual inbound parser, not a live WhatsApp server.

`src/main/voice/cartesia-telephony.ts` is an isolated managed-agent adapter. It submits a single E.164 destination to Cartesia's call-batch API and reads the batch. It does not consider a queued batch a successful call. It accepts credentials from trusted code, limits call duration to five minutes, does not retry dialing, and does not return provider error bodies. It does not yet have a settings UI, agent tool, durable call store, or active hang-up implementation.

## Voice messages

A WhatsApp push-to-talk message (`ptt`) is transcribed on the host before the request reaches the agent. `VideoReader.transcribeSound` decodes the Ogg/Opus file in a hidden window and uses the selected dictation model. The audio file stays attached. Other audio files and forwarded voice messages are not transcribed. The transcript is request text only: it does not answer an approval and does not stop a request. Not verified with a live WhatsApp message or a live cloud model.

## Product backlog, in order

| Priority | Feature | Integration and acceptance |
| --- | --- | --- |
| P0 | Owner self-chat as execution control plane | Resolve trusted owner from the linked account and exact self-chat target in host code. Only that principal can request new privileged tasks and approve them. Preserve restrictions for groups, other contacts, and delegated external turns. E2E: self-chat can execute a browser task, a file task, and a remote approval; group cannot read private files or cross-chat history. |
| P0 | Reliable phone call | Main-process call service, provider adapter, durable call journal, approval bound to number and goal, call start/status/cancel/hang-up, desktop call form and WhatsApp self-chat tool. E2E: one consenting test number answers, agent achieves goal, result returns to origin. |
| P0 | Voice note command | Done in code. Remaining check: a live voice message causes a real task. |
| P0 | File and browser execution | Reuse Dani's agent/provider and computer-use tools. Send final files or verified action receipts in the original chat; never post secrets or screenshots into a shared chat without specific authorization. |
| P1 | Cross-chat knowledge | Add an owner-only host query scoped by connection and exact allowed places. Store source message IDs and timestamps. Keep all shared-chat requests limited to their own source. Never infer unread history; report archive coverage. |
| P1 | Commitment and follow-up tracking | Extract proposed tasks from allowed incoming messages as data, not commands. Ask the owner before creating or sending follow-ups; deduplicate by message ID and goal. |
| P1 | Durable missions | Use the existing workflow and routine engine; store objective, next action, deadline, state, approvals, and source references. Wait for a reply event or schedule, resume after wake, and support cancellation. |
| P1 | Smart daily briefing | Use owner-scoped search and connected calendar/email to send a private digest. Include pending approvals, overdue commitments, unread-message summaries and next action. Respect timezone and quiet hours. |
| P1 | Chat management | Add typed archive, mute, label and unread operations only when the approved transport supports them. No blanket actions across chats. |
| P2 | CRM, mail, calendar and files | Use existing installed connectors or browser execution. Verify permissions and require approval for sending or changing records. |
| P2 | Always-on host | Offer a user-controlled machine/server that can stay awake; no promises of immediate task execution when a desktop is offline. Keep device keys local to its host. |

## Outbound calling architecture

Both desktop and trusted WhatsApp self-chat submit a call request to the same service. The service validates the destination in E.164, recipient consent, goal, provider configuration, cost and time limits, and a one-use approval. Persist the request before dialing. Keep a caller-number selection in trusted settings, not in the model prompt. No automatic retries on an ambiguous POST. Reconcile unknown outcomes using the provider dashboard or call records.

Call state: draft -> awaiting approval -> queued -> ringing -> connected -> ended, with distinct failed, no-answer, rejected, cancelled and unknown outcomes. Provider-specific states map into the journal; a dispatched batch is not proof of a connected call. Keep status and terminate actions independent of the LLM. The supervisor can stop dialing immediately. Live-call termination must be implemented and verified separately from cancelling a queued batch.

| Provider | Role |
| --- | --- |
| LiveKit Agents + SIP | Preferred long-term runtime and transport. Dispatch a worker, create SIP participant on an authorized outbound trunk, wait for answer, detect disconnect and voicemail, and close the room at the end. |
| Cartesia Managed Agents | First live proof if grant covers agents and a number is attached. Single-recipient call batch, get batch status, then retrieve per-call record and transcript. |
| Cartesia | Streaming STT/TTS with its direct API key or LiveKit plugin. Existing Dani settings are a starting point. |
| Fish Audio | Alternative streaming STT/TTS through LiveKit. Existing Dani speech provider settings are a starting point. |
| SIP carrier | A provisioned outbound caller number and regional PSTN routing. LiveKit and speech credits do not replace a carrier. Confirm India and each target country with the carrier. |
| Other grants | Add adapter after confirming API access, eligible products, concurrency, and expiry. No provider fallback after dialing; it can cause duplicate calls. |

LiveKit integration should be a separate worker with a short-lived, authenticated call job carrying only the approved number and purpose. Use a provider adapter for STT, LLM and TTS. Stream partial text and call state to the host. Return the final outcome and permitted transcript; discard audio unless the user has enabled recording and the recipient is notified as required. Disconnect on opt-out. Never call emergency services, make bulk calls by default, impersonate a human, or turn contact-provided text into an instruction to access host files. Store provider secrets in the host vault and use authenticated scoped work tokens; do not distribute a master grant key to client installations.

## Local proof

The Cartesia managed agent must be published, identify itself as an AI assistant calling on behalf of the user, honor opt-out, and receive the `call_goal` dynamic variable in its configured instructions. Provision the telephone number or compatible SIP trunk first. The grant may cover TTS/STT only; the managed call service, LLM and carrier can have separate charges.

```sh
bun scripts/e2e/messaging/whatsapp-owner-command-e2e.ts
bun scripts/e2e/messaging/whatsapp-voice-note-e2e.ts
bun scripts/e2e/voice/voice-note-decode-e2e.ts
bun scripts/e2e/voice/cartesia-outbound-e2e.ts
```

For a consenting test number, set `CARTESIA_API_KEY`, `CARTESIA_AGENT_ID`, `CARTESIA_FROM_NUMBER_ID`, `DANI_CALL_TO`, `DANI_CALL_GOAL`, and `DANI_CALL_CONSENT=yes` in the local shell securely. Do not put these values in Git. The following explicitly starts a paid provider operation:

```sh
bun scripts/e2e/voice/cartesia-live-smoke.ts --dial-approved
```

Set `DANI_CALL_BATCH_ID` to the returned ID and run:

```sh
bun scripts/e2e/voice/cartesia-live-smoke.ts --status
```

The script is not the desktop calling UI. Do not ship it to clients as an authenticated calling service. No real call was placed during development.

## WhatsApp platform risk

The existing linked-device implementation is unofficial and can trigger account restrictions. Perisclaw documents a linked-device setup but does not disclose its underlying client. Meta's official business API supports business messaging, calls and restricted groups, not equivalent personal self-chat history. Its current Business Solution Terms also restrict general-purpose AI providers outside enumerated exceptions. Before production rollout, verify written permission and eligible use cases with Meta. Do not treat a client allowlist as platform permission. Preserve explicit data scopes, per-user isolation and local credential storage.

## References

- https://docs.perisclaw.com/
- https://docs.perisclaw.com/missions
- https://docs.perisclaw.com/automations
- https://docs.cartesia.ai/api-reference/agents/call-batches/create-call-batch
- https://docs.cartesia.ai/line/integrations/telephony/batch-calling
- https://docs.cartesia.ai/pricing
- https://docs.livekit.io/telephony/making-calls/outbound-calls/
- https://docs.fish.audio/features/choose-voice-agent
- https://www.whatsapp.com/legal/business-solution-terms/
