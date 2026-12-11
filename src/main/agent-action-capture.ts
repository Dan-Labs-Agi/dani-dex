import type { TeachSnapshot } from "@openbot/contracts/ipc";
import { AgentActionLog, type AgentAction, type AgentActionRecord, AgentActionRecorder } from "../backend/agent-action-log";

export interface AgentActionCaptureOptions {
  /** Where the session files go. One jsonl per run, under the app's own data folder. */
  directory: string;
  /** A read of the window the action was aimed at, taken after the action. */
  snapshot: (window: { pid: number | null; windowId: number }) => Promise<TeachSnapshot | null>;
  /** The model answering, when one can be named. Left out rather than guessed: the record then says null. */
  producedBy?: () => string | null;
  /** The provider serving the model, when it is reachable. */
  providerId?: () => string | null;
}

/**
 * The feed from the driver tap to the action log. Every action the driver answers is written down with what the
 * window looked like after it, in the order the driver answered, so a session reads as the run happened.
 */
export function agentActionCapture(options: AgentActionCaptureOptions) {
  let log: AgentActionLog | null = null;
  let recorder: AgentActionRecorder | null = null;
  let instruction: string | undefined;
  let agentId: string | undefined;
  let queue: Promise<unknown> = Promise.resolve();

  const start = (): void => {
    log = new AgentActionLog(options.directory, {
      ...(instruction ? { instruction } : {}),
      ...(agentId ? { agentId } : {}),
      ...(options.producedBy ? { producedBy: options.producedBy } : {}),
      ...(options.providerId ? { providerId: options.providerId } : {}),
    });
    recorder = new AgentActionRecorder({ log, snapshot: options.snapshot });
  };

  return {
    /**
     * The user's own words for the run now starting, and the agent they were said to. A different instruction
     * starts a new session file; the agent id is kept so the record can be joined to its configuration later.
     */
    begin(text: string, agent?: string): void {
      const trimmed = text.trim();
      if (trimmed === "" || (trimmed === instruction && agent === agentId)) return;
      instruction = trimmed;
      if (agent !== undefined) agentId = agent;
      start();
    },
    /** Records one answered action. Writes are serialized so the file keeps the driver's own order. */
    record(action: AgentAction): Promise<AgentActionRecord | null> {
      if (!recorder) start();
      const active = recorder;
      if (!active) return Promise.resolve(null);
      const next = queue.then(() => active.record(action)).catch(() => null);
      queue = next;
      return next;
    },
    sessionId(): string | null {
      return log?.sessionId ?? null;
    },
    path(): string | null {
      return log?.path ?? null;
    },
    idle(): Promise<unknown> {
      return queue;
    },
  };
}
