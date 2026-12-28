import { randomUUID } from "node:crypto";
import type { TrajectoryStore } from "./trajectory-store";
import type { JsonObject, RunArtefacts, RunOutcome, RunRecord, RunStatus, RunStep } from "./types";

export interface RunStart {
  agentId: string;
  taskText: string;
  model: string;
  route: string;
  taskId?: string | null;
  startedAt?: string;
  artefacts?: RunArtefacts;
  meta?: JsonObject;
  threadId?: string;
  messageIds?: string[];
}

export interface RunFinish {
  status: RunStatus;
  outcome: RunOutcome;
  finalAnswer: string | null;
  tokens?: number | null;
}

/**
 * Records one run from start to finish.
 *
 * Steps are held in memory and written once at the end, so a crash loses the
 * run rather than leaving a half-written file that later reads treat as real.
 */
export class RunRecorder {
  readonly #store: TrajectoryStore;
  readonly #start: RunStart;
  readonly #startedAt: string;
  readonly #runId: string;
  readonly #steps: RunStep[] = [];

  constructor(store: TrajectoryStore, start: RunStart, runId?: string) {
    this.#store = store;
    this.#start = start;
    this.#startedAt = start.startedAt ?? new Date().toISOString();
    this.#runId = runId ?? `run-${randomUUID()}`;
  }

  get runId(): string {
    return this.#runId;
  }

  get startedAt(): string {
    return this.#startedAt;
  }

  step(step: Omit<RunStep, "index" | "at"> & { at?: string }): void {
    this.#steps.push({ ...step, index: this.#steps.length, at: step.at ?? new Date().toISOString() });
  }

  steps(): readonly RunStep[] {
    return this.#steps;
  }

  finish(finish: RunFinish): RunRecord {
    const record: RunRecord = {
      version: 1,
      runId: this.#runId,
      agentId: this.#start.agentId,
      taskId: this.#start.taskId ?? null,
      taskText: this.#start.taskText,
      model: this.#start.model,
      route: this.#start.route,
      startedAt: this.#startedAt,
      endedAt: new Date().toISOString(),
      status: finish.status,
      outcome: finish.outcome,
      finalAnswer: finish.finalAnswer,
      steps: this.#steps,
      tokens: finish.tokens ?? null,
      artefacts: this.#start.artefacts,
      meta: this.#start.meta,
      threadId: this.#start.threadId,
      messageIds: this.#start.messageIds,
    };
    return this.#store.save(record);
  }
}
