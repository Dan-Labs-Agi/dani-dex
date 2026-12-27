# harness-improvement

The self-improvement loop: record runs, name what failed, group the failures,
rewrite the artefact that caused them, and adopt the rewrite only when a
held-out task set improves.

Read [docs/architecture/harness-self-improvement.md](../../../../docs/architecture/harness-self-improvement.md)
first: it explains the four parts, the guards, and what is not proven.

| File | What it holds |
| --- | --- |
| `types.ts` | run, finding, cluster, proposal, gate types |
| `trajectory-store.ts` | durable run history: one file per run plus an index |
| `recorder.ts` | records one run from start to finish |
| `turn-capture.ts` | adapts a finished app turn into a run |
| `failure-classifier.ts` | names failures from a run's steps and outcome |
| `failure-clusters.ts` | groups like failures, names the fix target |
| `artefacts.ts` | versioned prompt, skill and tool-hint text; protected guard; rollback |
| `rewriter.ts` | asks the model for one artefact edit, validates it |
| `diff.ts` | line diff for a rewrite |
| `eval-set.ts` | the fixed dev and held-out tasks with their checks |
| `sandbox.ts` | the four file tools a task runs against |
| `eval-runner.ts` | one task end to end: model turn, tool call, result, check |
| `gate.ts` | baseline against candidate, adopt or reject |
| `report.ts` | counts, class totals and the top clusters |
| `model-route.ts` | the free route (no key) |
| `scripted-route.ts` | a model double for tests; never evidence |
| `redact.ts` | masks credentials before a run is written |

Run the tests: `bunx vitest run src/backend/agent/harness-improvement`.
Run the loop: `bun run scripts/harness-improvement/cli.ts improve`.
