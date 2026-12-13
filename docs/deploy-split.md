# Deploying the free route: two branches, two targets

The worker and the app come from different branches. Shipping both from one
branch breaks something that does not fail loudly.

| Target | Branch | Why only this side works |
|---|---|---|
| Worker `dani-account` | `fix/tools-on-the-free-route` (off `integration/night`) | it is the only side with the quota: `apps/dani-account/src/freechat-quota.ts`, migration `0007`, and the `reserveFreeChat` wiring in `index.ts` |
| App build | `fix/tools-autoinstall` (off `feat/dani-runtime-autoinstall`, 8b3d3064) | it is the only side with the model names a shipped app resolves to: Dani One = `dani-free-auto`, Dani Two = `dani-auto-cloud`, plus the proxy that translates them to the ids the endpoint serves |

Deploying the worker from the autoinstall side removes the 300 messages a day
cap and drops migration `0007` from the tree. Nothing errors. It just stops
counting.

Order: worker first, then build. An old client against the new worker behaves
the same as before. A new build against the old worker sends a body the old
handler rejects with `400 invalid_messages`, which the app shows as "Free chat
is busy". Never the other way round.

Both branches carry the same tool fix: `tools` and `tool_choice` leave the app,
`tool_calls` come back, and user, assistant-with-tool_calls and tool turns all
survive the trim. Proof on either branch:

    bun scripts/e2e/providers/tools-on-the-wire-proof.ts

One difference worth knowing: until `78d68630` on the autoinstall side, that
worker ignored a pinned model id and always tried the deep model first, so
"Dani One" cost a 35 second turn. The alias map in `freechat.ts` on that branch
fixes it.
