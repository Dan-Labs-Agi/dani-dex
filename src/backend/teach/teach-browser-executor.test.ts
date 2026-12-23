import type { BrowserTarget, TeachStep, TeachTrace } from "@dani-dex/contracts/ipc";
import { describe, expect, it } from "vitest";
import { type BrowserReplayPort, browserReplayExecutor, browserTargetOf } from "./teach-browser-executor";
import { replayTrace } from "./teach-replay";

const step = (index: number, partial: Partial<TeachStep>): TeachStep => ({
  index,
  at: index,
  action: "click",
  ...partial,
});
const trace = (steps: TeachStep[]): TeachTrace => ({ id: "t", name: "Sign in", status: "ready", startedAt: 0, steps });

function port(present: (target: BrowserTarget) => boolean) {
  const calls: string[] = [];
  const fake: BrowserReplayPort = {
    exists: async (target) => present(target),
    click: async (_target, count) => void calls.push(`click:${count}`),
    type: async (_target, text) => void calls.push(`type:${text}`),
    press: async (key) => void calls.push(`press:${key}`),
    select: async (_target, option) => void calls.push(`select:${option}`),
    scroll: async (direction) => void calls.push(`scroll:${direction}`),
    navigate: async (url) => void calls.push(`navigate:${url}`),
  };
  return { fake, calls };
}

describe("browserTargetOf", () => {
  it("prefers role and name, then text, selector, and a point last", () => {
    expect(browserTargetOf({ role: "button", label: "Save", selector: "#a" })).toEqual({
      kind: "role",
      role: "button",
      name: "Save",
      exact: true,
    });
    expect(browserTargetOf({ text: "Next", selector: "#a" })).toEqual({ kind: "text", text: "Next", exact: true });
    expect(browserTargetOf({ selector: "#a" })).toEqual({ kind: "css", selector: "#a" });
    expect(browserTargetOf({ x: 4, y: 5 })).toEqual({ kind: "point", x: 4, y: 5 });
    expect(browserTargetOf({})).toBeNull();
    expect(browserTargetOf(undefined)).toBeNull();
  });
});

describe("browser replay", () => {
  const login = trace([
    step(0, { action: "navigate", value: "https://example.test/login" }),
    step(1, { action: "type", masked: true, value: "{{secret}}", target: { role: "textbox", label: "Password" } }),
    step(2, { action: "key", value: "Enter" }),
    step(3, { action: "double_click", target: { role: "button", label: "Open" } }),
  ]);

  it("runs every step, typing the given parameter", async () => {
    const { fake, calls } = port(() => true);
    const result = await replayTrace(login, browserReplayExecutor(fake), { password: "pw-1" });
    expect(result).toEqual({ status: "completed", done: 4 });
    expect(calls).toEqual(["navigate:https://example.test/login", "type:pw-1", "press:Enter", "click:2"]);
  });

  it("stops at a target that is not on the page and clicks nothing else", async () => {
    const { fake, calls } = port((target) => !(target.kind === "role" && target.name === "Open"));
    const result = await replayTrace(login, browserReplayExecutor(fake), { password: "pw-1" });
    expect(result).toMatchObject({ status: "stopped", at: 3, reason: "missing_target" });
    expect(calls).not.toContain("click:2");
  });

  it("never writes a typed value into the stop detail", async () => {
    const { fake } = port(() => true);
    fake.type = async (_target, text) => {
      throw new Error(`rejected ${text}`);
    };
    const result = await replayTrace(login, browserReplayExecutor(fake), { password: "pw-1" });
    expect(result.status).toBe("stopped");
    expect(JSON.stringify(result)).not.toContain("pw-1");
  });
});
