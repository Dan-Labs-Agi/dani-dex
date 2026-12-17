/**
 * First-run setup must never leave the spinner up for ever. The save runs the whole agent initialization, and any
 * await inside it that never settles used to hold the first-run screen with no way out and no message. This bounds
 * the wait so the screen can always say what happened.
 */
export const FIRST_RUN_SAVE_BUDGET_MS = 60_000;

export type SettledWithin<T> =
  | { status: "settled"; value: T }
  | { status: "failed"; cause: unknown }
  | { status: "timed-out" };

export function settleWithin<T>(work: () => Promise<T>, budgetMs: number): Promise<SettledWithin<T>> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ status: "timed-out" }), budgetMs);
    const settle = (outcome: SettledWithin<T>): void => {
      clearTimeout(timer);
      resolve(outcome);
    };
    let pending: Promise<T>;
    try {
      pending = work();
    } catch (cause) {
      settle({ status: "failed", cause });
      return;
    }
    pending.then(
      (value) => settle({ status: "settled", value }),
      (cause) => settle({ status: "failed", cause }),
    );
  });
}
