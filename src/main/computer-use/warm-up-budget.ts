import { Effect, Fiber, Option } from "effect";

/**
 * How long first-run setup waits for Computer Use to warm up before carrying on. The warm-up spawns a driver and
 * asks it for its permissions; if that never answers, waiting on it forever leaves setup spinning with no way out.
 */
export const COMPUTER_USE_WARM_UP_BUDGET_MS = 15_000;

export type WarmUpOutcome = "ready" | "timed-out";

/**
 * Waits for a warm-up that may never finish. The warm-up runs in its own fiber, so giving up here stops waiting
 * without interrupting it: the driver can still come up later, and setup is never held hostage by it.
 */
export function waitForWarmUp<A, E>(
  fiber: Fiber.Fiber<A, E>,
  options: { budgetMs?: number; warn: (message: string) => void },
): Effect.Effect<WarmUpOutcome, E> {
  return Fiber.join(fiber).pipe(
    Effect.timeoutOption(options.budgetMs ?? COMPUTER_USE_WARM_UP_BUDGET_MS),
    Effect.map((joined) => {
      if (Option.isSome(joined)) return "ready" as const;
      options.warn("Computer Use did not finish warming up in time. Setup carried on without it.");
      return "timed-out" as const;
    }),
  );
}
