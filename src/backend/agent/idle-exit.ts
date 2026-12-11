export interface ExitFacts {
  readonly ranForMs: number;
  readonly stableAfterMs: number;
  readonly inUse: boolean;
  readonly stopping: boolean;
}

/**
 * A provider process that had run stably and had no work in flight when it exited was reaped (idle reaper, SIGTERM,
 * OOM). That is the same state as an idle release: the composer stays usable and the next send starts it again.
 */
export function exitIsIdleRelease(facts: ExitFacts): boolean {
  return !facts.stopping && !facts.inUse && facts.ranForMs >= facts.stableAfterMs;
}

/** After repeated crashes with nothing else ready, retry slowly instead of staying blocked until the app restarts. */
export const BLOCKED_RETRY_MS = 30_000;
