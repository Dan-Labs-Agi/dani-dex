import { Effect, Exit } from "effect";
import { stopKey } from "../agent-service-rules";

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

export function recordFailedStop<E>(
  failedStops: Map<string, string>,
  agentId: string,
  taskId: string | null,
  turnId: string,
  stop: Effect.Effect<boolean, E>,
): Effect.Effect<boolean, E> {
  const key = stopKey(agentId, taskId);
  return Effect.suspend(() => {
    failedStops.delete(key);
    return stop.pipe(
      Effect.onExit((exit) =>
        Effect.sync(() => {
          if (!Exit.isSuccess(exit) || !exit.value) failedStops.set(key, turnId);
        }),
      ),
    );
  });
}
