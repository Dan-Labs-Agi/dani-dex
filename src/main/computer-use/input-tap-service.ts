import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import type { TeachCaptureStatus, TeachTrace } from "@openbot/contracts/ipc";
import { InputTapSteps, parseInputTapLine } from "../../backend/teach/input-tap-parser";
import type { TeachTraceStore } from "../../backend/teach/teach-trace-store";
import type { DesktopTeachRecorder } from "./desktop-teach-recorder";

type Spawn = (path: string) => ChildProcessWithoutNullStreams;

const READY_TIMEOUT_MS = 5_000;

/** Runs the input tap helper (macOS Swift, Linux X11 Python) while a Teach recording is open and stores what the user does. */
export class InputTapService {
  readonly #store: TeachTraceStore;
  readonly #helperPath: () => string;
  readonly #platform: NodeJS.Platform;
  readonly #spawn: Spawn;
  readonly #screens: Pick<DesktopTeachRecorder, "start" | "stop"> | undefined;
  #child: ChildProcessWithoutNullStreams | null = null;
  #status: TeachCaptureStatus = { state: "idle", steps: 0 };
  #queue: Promise<unknown> = Promise.resolve();
  #steps = new InputTapSteps();

  constructor(options: {
    store: TeachTraceStore;
    helperPath: () => string;
    platform?: NodeJS.Platform;
    spawn?: Spawn;
    screens?: Pick<DesktopTeachRecorder, "start" | "stop">;
  }) {
    this.#store = options.store;
    this.#helperPath = options.helperPath;
    this.#platform = options.platform ?? process.platform;
    this.#screens = options.screens;
    this.#spawn =
      options.spawn ??
      ((path) =>
        spawn(path, [], {
          stdio: ["pipe", "pipe", "pipe"],
          env: { ...process.env, DANI_INPUT_TAP_OWN_PID: String(process.pid) },
        }));
  }

  status(): TeachCaptureStatus {
    return { ...this.#status };
  }

  async start(traceId: string): Promise<TeachCaptureStatus> {
    if (this.#platform !== "darwin" && this.#platform !== "linux")
      return this.#set({ state: "unsupported", steps: 0, reason: "macOS and Linux (X11) only" });
    const trace = await this.#store.get(traceId);
    if (trace.status !== "recording") throw new Error("This recording is finished.");
    if (this.#child) return { state: "error", steps: 0, reason: "capture_in_progress" };
    this.#steps = new InputTapSteps();
    this.#set({ state: "starting", traceId, steps: 0 });
    const child = this.#spawn(this.#helperPath());
    this.#child = child;
    const ready = new Promise<void>((resolve) => {
      const lines = createInterface({ input: child.stdout });
      const disconnect = () => {
        clearTimeout(timer);
        lines.close();
        if (this.#child !== child) return false;
        this.#child = null;
        return true;
      };
      const timer = setTimeout(() => {
        if (disconnect()) {
          this.#set({ state: "error", traceId, steps: 0, reason: "tap_start_timeout" });
          child.kill("SIGTERM");
        }
        resolve();
      }, READY_TIMEOUT_MS);
      lines.on("line", (line) => {
        if (this.#child !== child) return;
        const event = parseInputTapLine(line);
        if (!event) return;
        if (event.t === "ready") {
          clearTimeout(timer);
          if (this.#status.state === "starting") this.#screens?.start();
          this.#set({ state: "capturing", traceId, steps: this.#status.steps });
          resolve();
        } else if (event.t === "error") {
          disconnect();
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
          child.kill("SIGTERM");
          resolve();
        } else if (this.#status.state === "capturing") this.#enqueue(traceId, this.#steps.push(event, Date.now()));
      });
      child.on("error", (error) => {
        if (disconnect()) this.#set({ state: "error", traceId, steps: 0, reason: error.message });
        resolve();
      });
      child.on("close", () => {
        if (disconnect()) this.#set({ ...this.#status, state: "error", reason: "tap_exited" });
        resolve();
      });
    });
    await ready;
    return this.status();
  }

  async stop(): Promise<TeachCaptureStatus> {
    this.#screens?.stop(false);
    return this.#drain();
  }

  async finish(traceId: string): Promise<TeachTrace> {
    if (this.#status.traceId !== traceId || this.#status.state === "idle") return this.#store.stop(traceId);
    const screens = this.#screens?.stop(true);
    await this.#drain();
    return this.#store.stop(traceId, screens);
  }

  async #drain(): Promise<TeachCaptureStatus> {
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
        .then(() => {
          this.#status = { ...this.#status, steps: this.#status.steps + 1 };
        })
        .catch(() => undefined);
    }
  }

  #set(status: TeachCaptureStatus): TeachCaptureStatus {
    this.#status = status;
    return { ...status };
  }
}
