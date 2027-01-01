import { describe, expect, it, vi } from "vitest";
import { IdleRestart } from "./idle-restart";

function setup(input: { safe: boolean; maxWaitMs?: number; pollMs?: number }) {
  const logs: string[] = [];
  const published: { waitingFor: string[] }[] = [];
  let relaunched = 0;
  const updater = {
    getStatus: () => ({ phase: "ready" }),
    installUpdate: () => ({}),
    setIdleRestart: (status: { waitingFor: string[] } | null) => {
      if (status) published.push(status);
    },
    // biome-ignore lint/nursery/noUnsafeTypeAssertion: a fake updater; the real one needs a full UpdateStatus.
  } as never;
  const restart = new IdleRestart({
    updater,
    describeReadiness: () =>
      input.safe ? { safeToRestart: true, reasons: [] } : { safeToRestart: false, reasons: ["routine-run"] },
    holdRoutines: () => undefined,
    releaseRoutines: () => undefined,
    recordHold: () => undefined,
    relaunch: () => {
      relaunched += 1;
    },
    log: (message) => logs.push(message),
    pollMs: input.pollMs ?? 1,
    ...(input.maxWaitMs === undefined ? {} : { maxWaitMs: input.maxWaitMs }),
  });
  return { restart, logs, published, relaunched: () => relaunched };
}

async function until(predicate: () => boolean, ms: number): Promise<boolean> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  return predicate();
}

describe("the idle restart", () => {
  it("waits while work is running and does not restart", async () => {
    const { restart, published, relaunched } = setup({ safe: false, pollMs: 1 });
    restart.request("relaunch");
    await vi.waitFor(() => expect(published.at(-1)?.waitingFor).toEqual(["routine-run"]));
    expect(relaunched()).toBe(0);
    restart.dispose();
  });

  it("restarts anyway once the wait bound is reached, and says what it interrupted", async () => {
    const { restart, logs, relaunched } = setup({ safe: false, pollMs: 1, maxWaitMs: 0 });
    restart.request("relaunch");
    expect(await until(() => relaunched() === 1, 2_000)).toBe(true);
    expect(logs.join(" ")).toContain("restarting anyway");
    expect(logs.join(" ")).toContain("routine-run");
    restart.dispose();
  });

  it("restarts at once when nothing is running", async () => {
    const { restart, relaunched } = setup({ safe: true, pollMs: 1 });
    restart.request("relaunch");
    expect(await until(() => relaunched() === 1, 2_000)).toBe(true);
    restart.dispose();
  });
});
