import { Effect } from "effect";

const PROVIDER_SESSION_BUSY_RETRY_MS = 15_000;
const PROVIDER_SESSION_BUSY_RETRY_MAX_MS = 2 * 60_000;
const SESSION_RESUME_TIMEOUT_RETRIES = 3;

interface SessionRetry {
  refusals: number;
  waiting: boolean;
  resumeTimeouts: Map<string, number>;
}

interface SessionStartRetryOptions {
  scheduleDrain(agentId: string): void;
}

export class SessionStartRetry {
  readonly #scheduleDrain: SessionStartRetryOptions["scheduleDrain"];
  readonly #busyRetries = new Map<string, SessionRetry>();

  constructor(options: SessionStartRetryOptions) {
    this.#scheduleDrain = options.scheduleDrain;
  }

  retryBusySession(agentId: string): Effect.Effect<void> {
    const entry = this.#busyRetryEntry(agentId);
    if (entry.waiting) return Effect.void;
    entry.waiting = true;
    entry.refusals += 1;
    const delay = Math.min(
      PROVIDER_SESSION_BUSY_RETRY_MS * 2 ** (entry.refusals - 1),
      PROVIDER_SESSION_BUSY_RETRY_MAX_MS,
    );
    const retry = Effect.sync(() => {
      if (this.#busyRetries.get(agentId) !== entry) return;
      entry.waiting = false;
      this.#scheduleDrain(agentId);
    });
    return Effect.asVoid(Effect.forkDetach(retry.pipe(Effect.delay(delay))));
  }

  mayRetryResume(agentId: string, lane: string): boolean {
    const entry = this.#busyRetryEntry(agentId);
    const tries = entry.resumeTimeouts.get(lane) ?? 0;
    if (tries >= SESSION_RESUME_TIMEOUT_RETRIES) {
      entry.resumeTimeouts.delete(lane);
      if (entry.resumeTimeouts.size === 0 && !entry.waiting) this.#busyRetries.delete(agentId);
      return false;
    }
    entry.resumeTimeouts.set(lane, tries + 1);
    return true;
  }

  #busyRetryEntry(agentId: string): SessionRetry {
    const entry = this.#busyRetries.get(agentId) ?? { refusals: 0, waiting: false, resumeTimeouts: new Map() };
    this.#busyRetries.set(agentId, entry);
    return entry;
  }

  forget(agentId: string): void {
    this.#busyRetries.delete(agentId);
  }

  clear(): void {
    this.#busyRetries.clear();
  }
}
