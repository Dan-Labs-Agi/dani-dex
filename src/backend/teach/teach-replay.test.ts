import type { TeachStep, TeachTrace } from "@dani-dex/contracts/ipc";
import { describe, expect, it } from "vitest";
import { type ReplayExecutor, replayParameters, replayTrace } from "./teach-replay";

const step = (index: number, partial: Partial<TeachStep>): TeachStep => ({
  index,
  at: index,
  action: "click",
  ...partial,
});
const trace = (steps: TeachStep[]): TeachTrace => ({ id: "t", name: "Check in", status: "ready", startedAt: 0, steps });

const workflow = trace([
  step(0, { action: "click", target: { role: "button", label: "New guest" } }),
  step(1, { action: "type", masked: true, value: "{{secret}}", target: { role: "textbox", label: "Password" } }),
  step(2, { action: "key", value: "Enter" }),
  step(3, { action: "click", target: { role: "button", label: "Save" } }),
]);

function executor(missing: string[] = [], failOn?: number) {
  const performed: { index: number; value: string | undefined }[] = [];
  const fake: ReplayExecutor = {
    locate: async (s) => (missing.includes(s.target?.label ?? "") ? null : { found: s.index }),
    perform: async (s, _handle, value) => {
      if (s.index === failOn) throw new Error(`could not use ${value}`);
      performed.push({ index: s.index, value });
    },
  };
  return { fake, performed };
}

describe("replayTrace", () => {
  it("names the parameters the same way the draft does", () => {
    expect([...replayParameters(workflow)]).toEqual([[1, "password"]]);
  });

  it("stops before acting when a parameter is missing", async () => {
    const { fake, performed } = executor();
    const result = await replayTrace(workflow, fake, {});
    expect(result).toMatchObject({ status: "stopped", reason: "missing_parameter", done: 0 });
    expect(performed).toEqual([]);
  });

  it("runs every step in order and feeds the parameter, not the recorded placeholder", async () => {
    const { fake, performed } = executor();
    expect(await replayTrace(workflow, fake, { password: "hunter2" })).toEqual({ status: "completed", done: 4 });
    expect(performed.map((entry) => entry.index)).toEqual([0, 1, 2, 3]);
    expect(performed[1]?.value).toBe("hunter2");
  });

  it("stops on the first target that is not on screen and does not skip ahead", async () => {
    const { fake, performed } = executor(["Password"]);
    const result = await replayTrace(workflow, fake, { password: "x" });
    expect(result).toMatchObject({ status: "stopped", at: 1, done: 1, reason: "missing_target" });
    expect(performed.map((entry) => entry.index)).toEqual([0]);
  });

  it("stops when an action fails and keeps the typed value out of the message", async () => {
    const { fake } = executor([], 1);
    const result = await replayTrace(workflow, fake, { password: "hunter2" });
    expect(result).toMatchObject({ status: "stopped", at: 1, reason: "action_failed" });
    expect(JSON.stringify(result)).not.toContain("hunter2");
  });
});
