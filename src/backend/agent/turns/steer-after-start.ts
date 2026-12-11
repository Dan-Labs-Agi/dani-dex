export interface SteerAfterStartInput {
  readonly explain: boolean;
  readonly steers: boolean;
  readonly activeTurnId: string | null;
  readonly snapshotThreadId: string | null | undefined;
  readonly agentThreadId: string | null | undefined;
  readonly laneActive: boolean;
}

/**
 * A message typed before the turn id exists (the first second or two of a turn) is queued, then steered once the
 * turn starts. Returns the thread to wait on, or null when the message should just queue.
 */
export function threadToSteerAfterStart(input: SteerAfterStartInput): string | null {
  if (!input.explain || !input.steers || input.activeTurnId !== null || !input.laneActive) return null;
  return input.snapshotThreadId || input.agentThreadId || null;
}
