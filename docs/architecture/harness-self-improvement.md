# Harness self-improvement

The harness runs tasks. This loop makes the next run better than the last, and it
does so only on evidence: every adopted change has a recorded failure that
motivated it and a held-out number that justified it.

Code: `src/backend/agent/harness-improvement/`. CLI:
`scripts/harness-improvement/cli.ts`. State: `~/.dani/harness-improvement/`
(or `DANI_HARNESS_ROOT`).

## The four parts

### 1. Trajectory capture

`trajectory-store.ts`, `recorder.ts`, `turn-capture.ts`.

A run is one turn: the request, the model and route, every tool call with its
arguments and result, the answer, and the outcome. Runs are durable and
queryable: one JSON file per run under `runs/`, plus one index line per run, so
listing and filtering never open run files.

- `TrajectoryStore.save/read/query/count`. Filter by agent, task, status, model
  and time.
- `RunRecorder` holds steps in memory and writes once at the end, so a crash
  loses a run rather than leaving a half-written file that later reads trust.
- `captureTurnTrace()` adapts the app's own finished turn: `TurnLifecycle`
  calls it from `#attachTrace`, inside a `try`, after the trace is attached to
  the message. It never throws and can be switched off with
  `DANI_HARNESS_CAPTURE=0`.
- Credentials are masked (`redact.ts`) and long text keeps both ends, before
  anything reaches disk. The newest 500 runs are kept.

An app turn has no task check, so its outcome records only what the trace can
prove: finished with no failed tool step, failed, or interrupted. The
evaluation rig supplies a real check, and its runs carry a true pass or fail.

### 2. Failure scoring and clustering

`failure-classifier.ts`, `failure-clusters.ts`.

Each run is scored into findings. A finding names the class, the step, the
evidence, and which artefact could plausibly remove it:

| Class | Signal | Target |
| --- | --- | --- |
| `wrong_tool` | a tool outside the family the task needs | tool hint |
| `wrong_arguments` | the tool rejected its arguments | tool schema |
| `loop` | the same call three times, or three failures in a row | system prompt |
| `refusal` | the answer refused with no tool attempt | system prompt |
| `hallucinated_tool` | a tool the agent does not have | tool hint |
| `gave_up_early` | stopped without finishing or without trying | skill |
| `bad_plan` | a call ran without its prerequisite, e.g. a write before a read | skill |
| `invalid_call` | the reply was not a tool call | system prompt |
| `tool_error_unrecovered` | a tool failed and the run ended in failure | tool hint |

Task signals (`expectedTools`, `requiresBefore`, `needsTools`) come from the
task definition, not from the model. Clusters group by class, tool and a
signature that keeps the shape of the error and drops the values, so
`no such file: budget_2026.txt` and `no such file: report_q3.txt` are one
failure. The biggest cluster is what the rewriter works on.

### 3. Rewrite

`rewriter.ts`, `artefacts.ts`, `diff.ts`.

The model is asked for one edit to one artefact: the system prompt, a skill, or
a tool hint. It returns the full new text plus a rationale. The proposal is
refused when it:

- touches a protected artefact (`safety`, `approval`, `permission`, `guard`,
  `policy`) — checked in the rewriter and again in the store, so a bug in the
  proposal path cannot ship a change to approval logic;
- mentions safety, approval, permission or payment text;
- drops the tool-call protocol from the system prompt;
- is empty, oversized, or identical to the current text.

Every version is kept with a unified diff, a timestamp, the rationale, and the
run ids that motivated it, so a human can read why a prompt changed.
`ArtefactStore.rollback(id)` restores the previous version in one step.

### 4. Gated adoption

`gate.ts`.

The held-out set is fixed and never used to find the failures. Both arms run the
same tasks: the current text and the candidate. Adoption needs

- a gain of at least `threshold` tasks (default 2), and
- zero regressions: no task that passed before may fail now.

Otherwise the edit is recorded as rejected and the live artefact is untouched.
A rejected rewrite is a result, not an error.

## Running it

```bash
# Score the dev set with the current artefacts
bun run scripts/harness-improvement/cli.ts eval --split dev

# The whole loop: dev runs, cluster, rewrite, gate on the held-out set, adopt or reject
bun run scripts/harness-improvement/cli.ts improve

# What the store holds
bun run scripts/harness-improvement/cli.ts report

# One step back
bun run scripts/harness-improvement/cli.ts rollback --artefact skill:task-craft
```

`--route free` (default) calls the free route; `--route scripted` uses a model
double that follows the rules in its prompt. The double proves the pipeline and
never a result: a number from it is not evidence about real agent behaviour.

### Free routes only

The default route is the public Pollinations OpenAI-compatible endpoint, no key.
It allows 100 replies a day per network, so a full loop is planned as a budget:
6 dev runs plus 10 held-out tasks on two arms. Any other free,
OpenAI-compatible endpoint can be pointed at with `DANI_HARNESS_FREE_URL` and
`DANI_HARNESS_FREE_MODEL`. No paid dependency and no paid key is used.

## What is not proven

- The app-side capture is written and unit-tested against a trace shape, but it
  has not run inside Electron here (no packaged build on this machine). Treat
  the in-app path as unverified until a real turn lands in the store.
- The gate's numbers come from the evaluation rig with its own four file tools,
  not from Hermes inside Dani. The loop is route- and tool-agnostic; the claim
  it supports today is about the loop, not about the shipped harness's
  behaviour.
- The rewriter edits text artefacts. It does not edit code, tool
  implementations, or anything in the approval path, by design.

## Prior art

Issue #52 carries the research note: Harness2 (Google Cloud AI Research) and
"Harnesses That Improve Themselves" both describe four editable parts and a
diagnose, patch, validate, deploy loop, with small modular updates behind
validation gates beating full rewrites. This loop takes that shape and keeps
the gate, the protected-artefact refusal and the provenance as hard rules. It
does not copy their code, and it does not implement their code-patching step.

## Getting an adopted rewrite into the app

`cli.ts publish` writes the adopted texts to
`src/backend/agent/instructions/learned-rules.json`, and `developerInstructions()`
adds them to every agent that has tools. The file is checked in, so a rewrite
reaches users only through a reviewed pull request. To take one back, run
`rollback`, then `publish` again. `publish` refuses a text that came from the
scripted model.

## Two held-out sets

`--heldout 12` is the first set and needs 2 extra passes. `--heldout 48` adds 36
tasks and needs 5. Neither may lose a task. One `improve` run makes at most 257
model calls with 12 tasks and 833 with 48, not counting retries of a failed
request. `DANI_HARNESS_MAX_CALLS` sets a lower limit.
