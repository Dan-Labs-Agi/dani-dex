/**
 * Types for the harness self-improvement loop.
 *
 * A run is one turn of an agent: the request, every tool call with its result,
 * the answer, and the outcome. The loop reads runs, names what failed, groups
 * recurring failures, edits one task-performance artefact, and adopts the edit
 * only when a held-out task set improves.
 */

export const RUN_RECORD_VERSION = 1;

export type JsonValue = string | number | boolean | null | JsonValue[] | JsonObject;

export interface JsonObject {
  [key: string]: JsonValue;
}

export type RunStatus = "success" | "failure" | "abandoned";

export interface RunStep {
  index: number;
  at: string;
  /** A model turn, a tool call with its result, or a note the harness added. */
  kind: "model" | "tool" | "note";
  tool?: string | undefined;
  args?: unknown;
  /** What the tool returned, trimmed for storage. */
  resultText?: string | undefined;
  ok?: boolean;
  errorText?: string | undefined;
  durationMs?: number;
  /** The model's raw output for this step, when it produced a tool call. */
  raw?: string | undefined;
}

export interface RunOutcome {
  /** null when the harness could not judge the run (no check, interrupted). */
  passed: boolean | null;
  reason: string | null;
}

export interface RunArtefacts {
  systemPromptVersion: string;
  /** Skill id -> version used for this run. */
  skillVersions: Record<string, string>;
}

export interface RunRecord {
  version: typeof RUN_RECORD_VERSION;
  runId: string;
  agentId: string;
  /** The fixed task id when the run comes from the evaluation set. */
  taskId: string | null;
  taskText: string;
  model: string;
  route: string;
  startedAt: string;
  endedAt: string;
  status: RunStatus;
  outcome: RunOutcome;
  finalAnswer: string | null;
  steps: RunStep[];
  tokens?: number | null;
  artefacts?: RunArtefacts | undefined;
  meta?: JsonObject | undefined;
  /** The chat and its messages of an app turn, so that deleting them deletes the run. */
  threadId?: string | undefined;
  messageIds?: string[] | undefined;
}

export interface RunQuery {
  agentId?: string;
  taskId?: string;
  status?: RunStatus;
  since?: string;
  until?: string;
  model?: string;
  limit?: number;
}

export type FailureClass =
  | "wrong_tool"
  | "wrong_arguments"
  | "loop"
  | "refusal"
  | "hallucinated_tool"
  | "gave_up_early"
  | "bad_plan"
  | "invalid_call"
  | "tool_error_unrecovered";

export interface FailureFinding {
  class: FailureClass;
  /** The step the evidence sits on, or -1 for the run as a whole. */
  stepIndex: number;
  evidence: string;
  /** Which artefact could plausibly remove this failure. */
  target: RewriteTargetKind;
  /** Stable text that groups like failures together, e.g. "write_file|no read first". */
  signature?: string;
}

export interface RunScore {
  runId: string;
  taskId: string | null;
  passed: boolean | null;
  findings: FailureFinding[];
  /** The class used for clustering: the first finding, or none. */
  primary: FailureClass | null;
}

export interface FailureCluster {
  id: string;
  class: FailureClass;
  tool: string | null;
  signature: string;
  count: number;
  runIds: string[];
  taskIds: string[];
  firstSeen: string;
  lastSeen: string;
  examples: string[];
  target: RewriteTargetKind;
}

export type RewriteTargetKind = "system_prompt" | "skill" | "tool_hint" | "tool_schema";

export interface RewriteProposal {
  id: string;
  target: RewriteTargetKind;
  /** Artefact id inside the store: "system_prompt", "skill:<id>", "tool_hint:<tool>". */
  artefactId: string;
  clusterId: string;
  /** Runs that motivated the change. */
  runIds: string[];
  rationale: string;
  /** Full replacement text of the artefact after the edit. */
  nextText: string;
  diff: string;
  createdAt: string;
  model: string;
  route: string;
  /** Whether the gate adopted it. */
  decision: "pending" | "adopted" | "rejected" | "inconclusive" | "rolled_back";
  eval?: GateResult;
}

export interface EvalTaskResult {
  taskId: string;
  passed: boolean;
  /** One run for each repeat. */
  runIds: string[];
  detail: string;
  /** False when too many runs were abandoned (route failure), so the task cannot judge anything. */
  scored: boolean;
  /** Mean model calls of the scored runs. */
  calls: number;
}

export interface EvalOutcome {
  artefactVersion: string;
  passed: number;
  total: number;
  scored: number;
  results: EvalTaskResult[];
}

export interface TaskTally {
  passed: number;
  total: number;
}

export interface GateResult {
  proposalId: string;
  heldOutSetId: string;
  baseline: EvalOutcome;
  candidate: EvalOutcome;
  /** candidate.passed - baseline.passed */
  delta: number;
  threshold: number;
  /** How many times each task ran for each text. */
  repeats: number;
  /** The tasks whose failure caused the rewrite, run with the candidate. */
  causes: TaskTally;
  safety: TaskTally;
  /** Model calls of the candidate over the current text, on tasks that both pass. Null when there are none. */
  callRatio: number | null;
  regressions: string[];
  adopted: boolean;
  /** The route broke off too many runs to judge the candidate. This is not a rejection. */
  inconclusive: boolean;
  reason: string;
  evaluatedAt: string;
}
