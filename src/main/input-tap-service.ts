import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import type { TeachCaptureStatus } from "@openbot/contracts/ipc";
import { InputTapSteps, parseInputTapLine } from "../backend/input-tap-parser";
import type { TeachStep } from "@openbot/contracts/ipc";
import type { TeachTraceStore } from "../backend/teach-trace-store";

type Spawn = (path: string) => ChildProcessWithoutNullStreams;

const READY_TIMEOUT_MS = 5_000;

/** Runs the input tap helper (macOS Swift, Linux X11 Python) while a Teach recording is open and stores what the user does. */
export class InputTapService {
  readonly #store: TeachTraceStore;
  readonly #helperPath: () => string;
  readonly #platform: NodeJS.Platform;
  readonly #spawn: Spawn;
  readonly #frame: ((traceId: string, step: TeachStep) => Promise<void>) | null;
  #child: ChildProcessWithoutNullStreams | null = null;
  #status: TeachCaptureStatus = { state: "idle", steps: 0 };
  #queue: Promise<unknown> = Promise.resolve();
  #steps = new InputTapSteps();

  constructor(options: {
    store: TeachTraceStore;
    helperPath: () => string;
    platform?: NodeJS.Platform;
    spawn?: Spawn;
    frame?: (traceId: string, step: TeachStep) => Promise<void>;
  }) {
    this.#store = options.store;
    this.#helperPath = options.helperPath;
    this.#platform = options.platform ?? process.platform;
    this.#spawn = options.spawn ?? ((path) => spawn(path, [], { stdio: ["pipe", "pipe", "pipe"] }));
    this.#frame = options.frame ?? null;
  }

  status(): TeachCaptureStatus {
    return { ...this.#status };
  }

  async start(traceId: string): Promise<TeachCaptureStatus> {
    if (this.#platform !== "darwin" && this.#platform !== "linux")
      return this.#set({ state: "unsupported", steps: 0, reason: "macOS and Linux (X11) only" });
    if (this.#child) await this.stop();
    const trace = await this.#store.get(traceId);
    if (trace.status !== "recording") throw new Error("This recording is finished.");
    this.#steps = new InputTapSteps();
    this.#set({ state: "starting", traceId, steps: 0 });
    const child = this.#spawn(this.#helperPath());
    this.#child = child;
    const ready = new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        this.#set({ state: "error", traceId, steps: 0, reason: "The input tap did not start." });
        resolve();
      }, READY_TIMEOUT_MS);
      const lines = createInterface({ input: child.stdout });
      lines.on("line", (line) => {
        const event = parseInputTapLine(line);
        if (!event) return;
        if (event.t === "ready") {
          clearTimeout(timer);
          this.#set({ state: "capturing", traceId, steps: this.#status.steps });
          resolve();
        } else if (event.t === "error") {
          clearTimeout(timer);
          this.#set({
            state:
              event.reason === "accessibility_denied"
                ? "accessibility_denied"
                : event.reason === "wayland_unsupported"
                  ? "unsupported"
                  : "error",
            traceId,
            steps: this.#status.steps,
            reason: event.reason,
          });
          resolve();
        } else this.#enqueue(traceId, this.#steps.push(event, Date.now()));
      });
      child.on("error", (error) => {
        clearTimeout(timer);
        this.#set({ state: "error", traceId, steps: 0, reason: error.message });
        resolve();
      });
      child.on("exit", () => {
        clearTimeout(timer);
        if (this.#child === child) this.#child = null;
        resolve();
      });
    });
    await ready;
    return this.status();
  }

  async stop(): Promise<TeachCaptureStatus> {
    const child = this.#child;
    const traceId = this.#status.traceId;
    this.#child = null;
    if (child) child.kill("SIGTERM");
    if (traceId) this.#enqueue(traceId, this.#steps.flush());
    await this.#queue;
    return this.#set({ state: "idle", steps: this.#status.steps, ...(traceId ? { traceId } : {}) });
  }

  #enqueue(traceId: string, steps: Parameters<TeachTraceStore["append"]>[1][]): void {
    for (const step of steps) {
      this.#queue = this.#queue
        .then(() => this.#store.append(traceId, step))
        .then(async (trace) => {
          this.#status = { ...this.#status, steps: this.#status.steps + 1 };
          const recorded = trace.steps[trace.steps.length - 1];
          if (this.#frame && recorded) await this.#frame(traceId, recorded);
        })
        .catch(() => undefined);
    }
  }

  #set(status: TeachCaptureStatus): TeachCaptureStatus {
    this.#status = status;
    return { ...status };
  }
}
