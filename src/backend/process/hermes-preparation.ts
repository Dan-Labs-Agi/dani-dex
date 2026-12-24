import { Effect } from "effect";

let prepare: () => Promise<void> = async () => undefined;
let prepared: Promise<void> | null = null;

export function prepareHermesBeforeFirstUse(work: () => Promise<void>): void {
  prepare = work;
  prepared = null;
}

export function afterHermesPrepared<A, E, R>(use: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> {
  return Effect.promise(() => {
    prepared ??= prepare().catch(() => undefined);
    return prepared;
  }).pipe(Effect.andThen(use));
}
