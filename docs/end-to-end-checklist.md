# End-to-end checklist

This list has one row for each of the 15 product items. A row passes only when it works on a packaged build.
A test with a fake model, a fake server or a stubbed request does not pass a row. It only shows that the parts fit together.

State values:

- **Pass**: a person or a script saw it work on a packaged build with the real free Dani model.
- **Part**: some of the row works. The note says what is missing.
- **Needs owner**: the row needs a real account, a second person, a payment, an approval or a different computer.

Start a packaged build with its own `HOME` and with `--remote-debugging-port=<port>`. Do not test in a profile that you use.
The free models have a limit for each network address. When a turn says "The free models reached their limit", wait. In our tests the limit lasted from 12 to 34 minutes.

| # | Item | How to test | Live or fake | State on 23 Dec 2026 (Linux) |
|---|---|---|---|---|
| 1 | Model router and free proxy | `bun scripts/e2e/providers/free-route-live-e2e.ts` | Live | Pass on a local account worker. The longer chat limit needs a deploy of `apps/dani-account`. |
| 2 | No false refusals | `bun scripts/e2e/providers/no-refusal-grid.ts` with its tools mode. The three honesty prompts must be declined. | Live | Pass: no ordinary prompt was refused, 3 of 3 honesty prompts were declined. |
| 3 | Computer use and /goal | `bun scripts/computer-use-goal-e2e.ts <port> <driver socket>` | Live | Part: pass for X11 apps. The driver refuses input for native apps on KDE Wayland. No macOS or Windows run. |
| 4 | Invite people | Invite a second person by email. They join, show in Members, and lose access after a revoke. | Live | Needs owner: a second person and a real email. |
| 5 | Tool calling and Teach entry points | Ask an agent to write a file and to read it. Open Add to prompt > Teach a task and Teach desktop. `hermes-catalog-tools-e2e.ts` covers the catalog. | Live by hand, script is fake | Part: tool calls pass. Both Teach entries open and record. A browser recording became a saved skill, but the agent did not run that skill as asked. |
| 6 | Teach Desktop recording | Record five steps in a real app, make a skill from the recording, then run the skill. | Live | Part: pass in an X11 session with KCalc (record, make the skill, replay two times). No run on Wayland, macOS or Windows. Linux needs `xinput`, `xdotool` and `xprop`. |
| 7 | Hermes speed and queue | Send five short prompts and count the model requests and the time. `steer-before-turn-id-e2e.ts` covers the queue. | Live by hand, script is fake | Pass: 17 requests before, 10 after. The five prompts took 85 s before and 38 s after in one run each. The time also depends on the free models. |
| 8 | Self-improvement loop | `bun scripts/self-improve/instruction-loop.ts` | Live | Part: the loop scores, rejects and records. No change was good enough to keep yet. OSWorld needs a KVM host. |
| 9 | Plan rewrite | Not defined. | - | Needs owner: say what "Plan rewrite" means. |
| 10 | Full end-to-end test | All rows of this list. | - | Part: this list. |
| 11 | Slack inside Dani | Mention the bot in `#dani-test`. It answers in the thread. | Live | Needs owner: a Slack account and approval. |
| 12 | Persona marketplace | `bun scripts/persona-e2e.ts <port> "Product Manager"` | Live | Part: pass on the free model, with the first answer in 7.8 s. The Claude and ChatGPT models that some personas prefer need the owner. |
| 13 | No hedging and Agent Mail | Row 2 covers hedging. `bun scripts/agentmail-tools-e2e.ts`, then its live mode. | Grid live, mail fake | Part: mail passes with stubbed requests. The live mode makes an account, so it needs the owner. |
| 14 | Distribution and UGC | Publish one approved post for each platform through Postiz and keep the links. | Live | Needs owner: Postiz and social accounts. |
| 15 | Onboarding and Google sign-in | Clean profile, sign in, start the Business crew, and wait for one good answer. | Live | Part: pass with an email code. Google sign-in needs the owner. |
