import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import { redactText } from "@dani-dex/logging";
import { redactValue, trimText } from "./redact";
import { RUN_RECORD_VERSION, type RunQuery, type RunRecord, type RunStatus } from "./types";

const RUN_TEXT_LIMIT = 8_000;
const STEP_RESULT_LIMIT = 2_000;
const RAW_LIMIT = 1_500;
const DEFAULT_RETENTION_RUNS = 500;

export interface StoreOptions {
  /** Directory holding one JSON file per run plus the index. */
  root: string;
  /** Oldest runs beyond this count are deleted. */
  retention?: number;
}

/**
 * Durable, queryable run history.
 *
 * Layout: `<root>/runs/<runId>.json` for each run and `<root>/index.jsonl` with
 * one summary line per run, so listing and filtering never opens run files.
 */
export class TrajectoryStore {
  readonly #root: string;
  readonly #runs: string;
  readonly #index: string;
  readonly #retention: number;

  constructor(options: StoreOptions) {
    this.#root = options.root;
    this.#runs = join(options.root, "runs");
    this.#index = join(options.root, "index.jsonl");
    this.#retention = options.retention ?? DEFAULT_RETENTION_RUNS;
    mkdirSync(this.#runs, { recursive: true, mode: 0o700 });
  }

  get root(): string {
    return this.#root;
  }

  save(record: RunRecord): RunRecord {
    const stored = this.#bounded(record);
    writeFileSync(join(this.#runs, `${stored.runId}.json`), `${JSON.stringify(stored, null, 2)}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
    const summary: RunSummary = {
      runId: stored.runId,
      agentId: stored.agentId,
      taskId: stored.taskId,
      status: stored.status,
      passed: stored.outcome.passed,
      model: stored.model,
      route: stored.route,
      startedAt: stored.startedAt,
      endedAt: stored.endedAt,
      steps: stored.steps.length,
      ...(stored.threadId ? { threadId: stored.threadId } : {}),
      ...(stored.messageIds ? { messageIds: stored.messageIds } : {}),
    };
    appendFileSync(this.#index, `${JSON.stringify(summary)}\n`, { encoding: "utf8", mode: 0o600 });
    this.#prune();
    return stored;
  }

  read(runId: string): RunRecord | null {
    const path = join(this.#runs, `${runId}.json`);
    if (!existsSync(path)) return null;
    try {
      const parsed = JSON.parse(readFileSync(path, "utf8"));
      return isRunRecord(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  /** Every run summary, newest first, before any filter. */
  summaries(): RunSummary[] {
    return this.#entries().filter((run) => !run.deleted);
  }

  #entries(): RunSummary[] {
    if (!existsSync(this.#index)) return [];
    const lines = readFileSync(this.#index, "utf8")
      .split("\n")
      .filter((line) => line.trim().length > 0);
    const out: RunSummary[] = [];
    for (const line of lines) {
      try {
        const parsed = JSON.parse(line);
        if (isRunSummary(parsed)) out.push(parsed);
      } catch {
        // A torn line from a crash mid-append is skipped, not fatal.
      }
    }
    return out.sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  }

  query(query: RunQuery = {}): RunRecord[] {
    const limit = query.limit ?? 200;
    const picked = this.summaries()
      .filter((s) => (query.agentId === undefined ? true : s.agentId === query.agentId))
      .filter((s) => (query.taskId === undefined ? true : s.taskId === query.taskId))
      .filter((s) => (query.status === undefined ? true : s.status === query.status))
      .filter((s) => (query.model === undefined ? true : s.model === query.model))
      .filter((s) => (query.since === undefined ? true : s.startedAt >= query.since))
      .filter((s) => (query.until === undefined ? true : s.startedAt <= query.until))
      .slice(0, limit);
    const runs: RunRecord[] = [];
    for (const summary of picked) {
      const run = this.read(summary.runId);
      if (run) runs.push(run);
    }
    return runs;
  }

  /** Deletes the runs that match, with their files. */
  forget(matches: (run: RunSummary) => boolean): number {
    const summaries = this.summaries();
    const kept = summaries.filter((run) => !matches(run));
    if (kept.length === summaries.length) return 0;
    this.#keep(kept);
    return summaries.length - kept.length;
  }

  count(): number {
    return this.summaries().length;
  }

  #bounded(record: RunRecord): RunRecord {
    return {
      ...record,
      version: RUN_RECORD_VERSION,
      taskText: trimText(redactText(record.taskText), RUN_TEXT_LIMIT),
      finalAnswer: record.finalAnswer === null ? null : trimText(redactText(record.finalAnswer), RUN_TEXT_LIMIT),
      outcome: {
        passed: record.outcome.passed,
        reason: record.outcome.reason === null ? null : trimText(redactText(record.outcome.reason), STEP_RESULT_LIMIT),
      },
      steps: record.steps.map((step) => ({
        ...step,
        args: step.args === undefined ? undefined : redactValue(step.args, STEP_RESULT_LIMIT),
        resultText:
          step.resultText === undefined ? undefined : trimText(redactText(step.resultText), STEP_RESULT_LIMIT),
        errorText: step.errorText === undefined ? undefined : trimText(redactText(step.errorText), STEP_RESULT_LIMIT),
        raw: step.raw === undefined ? undefined : trimText(redactText(step.raw), RAW_LIMIT),
      })),
    };
  }

  #prune(): void {
    const entries = this.#entries();
    const summaries = entries.filter((run) => !run.deleted);
    if (summaries.length > this.#retention || summaries.length < entries.length)
      this.#keep(summaries.slice(0, this.#retention));
  }

  /**
   * Deletes every run but these. A file that another program holds stays in the index as deleted, so that the next save or delete tries again.
   */
  #keep(kept: readonly RunSummary[]): void {
    const keptIds = new Set(kept.map((run) => run.runId));
    const stuck = this.#entries().flatMap((run): RunSummary[] => {
      if (keptIds.has(run.runId)) return [];
      try {
        rmSync(join(this.#runs, `${run.runId}.json`), { force: true });
        return [];
      } catch {
        const { messageIds: _messages, threadId: _thread, ...rest } = run;
        return [{ ...rest, deleted: true }];
      }
    });
    const next = `${this.#index}.tmp`;
    writeFileSync(
      next,
      [...kept, ...stuck]
        .reverse()
        .map((run) => `${JSON.stringify(run)}\n`)
        .join(""),
      {
        encoding: "utf8",
        mode: 0o600,
      },
    );
    renameSync(next, this.#index);
  }
}

export interface RunSummary {
  runId: string;
  agentId: string;
  taskId: string | null;
  status: RunStatus;
  passed: boolean | null;
  model: string;
  route: string;
  startedAt: string;
  endedAt: string;
  steps: number;
  threadId?: string;
  messageIds?: string[];
  /** Its file could not be deleted yet. */
  deleted?: true;
}

function isRunSummary(value: unknown): value is RunSummary {
  if (!isDynamicRecord(value)) return false;
  const v = value;
  return typeof v.runId === "string" && typeof v.agentId === "string" && typeof v.startedAt === "string";
}

function isRunRecord(value: unknown): value is RunRecord {
  if (!isDynamicRecord(value)) return false;
  const v = value;
  return (
    v.version === RUN_RECORD_VERSION &&
    typeof v.runId === "string" &&
    typeof v.agentId === "string" &&
    typeof v.taskText === "string" &&
    typeof v.model === "string" &&
    typeof v.route === "string" &&
    typeof v.startedAt === "string" &&
    typeof v.endedAt === "string" &&
    (v.status === "success" || v.status === "failure" || v.status === "abandoned") &&
    Array.isArray(v.steps)
  );
}
