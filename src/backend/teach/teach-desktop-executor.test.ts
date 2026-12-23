import type { TeachStep, TeachTrace } from "@dani-dex/contracts/ipc";
import { describe, expect, it } from "vitest";
import {
  type DesktopElement,
  type DesktopReplayPort,
  desktopReplayExecutor,
  matchElement,
  normalRole,
} from "./teach-desktop-executor";
import { replayTrace } from "./teach-replay";

const step = (index: number, partial: Partial<TeachStep>): TeachStep => ({
  index,
  at: index,
  action: "click",
  ...partial,
});
const trace = (steps: TeachStep[]): TeachTrace => ({ id: "t", name: "Calc", status: "ready", startedAt: 0, steps });
const win = { id: "w1", app: "gnome-calculator", title: "Calculator" };

function port(elements: DesktopElement[], windowOpen = true) {
  const calls: string[] = [];
  const fake: DesktopReplayPort = {
    findWindow: async () => (windowOpen ? win : null),
    elements: async () => elements,
    click: async (_w, at, count) => void calls.push(`click:${"id" in at ? at.id : `${at.x},${at.y}`}:${count}`),
    type: async (_w, into, text) => void calls.push(`type:${into?.id ?? "-"}:${text}`),
    press: async (_w, key) => void calls.push(`press:${key}`),
    scroll: async (_w, direction) => void calls.push(`scroll:${direction}`),
  };
  return { fake, calls };
}

const tree: DesktopElement[] = [
  { id: "e1", role: "push button", name: "7" },
  { id: "e2", role: "push button", name: "Add" },
  { id: "e3", role: "text", name: "Result" },
];

describe("normalRole", () => {
  it("treats the same role on macOS, Windows and Linux as equal", () => {
    expect(normalRole("AXButton")).toBe("button");
    expect(normalRole("push button")).toBe("button");
    expect(normalRole("AXTextField")).toBe("textbox");
  });
});

describe("matchElement", () => {
  it("matches one element by name and role, ignoring case and spacing", () => {
    expect(matchElement(tree, { role: "AXButton", label: " add " })?.id).toBe("e2");
  });
  it("returns null for a renamed element and for two look-alikes", () => {
    expect(matchElement(tree, { role: "button", label: "Plus" })).toBeNull();
    const twin = [...tree, { id: "e9", role: "push button", name: "Add" }];
    expect(matchElement(twin, { role: "button", label: "Add" })).toBeNull();
  });
  it("does not accept the right name with the wrong role", () => {
    expect(matchElement(tree, { role: "checkbox", label: "Add" })).toBeNull();
  });
});

describe("desktop replay", () => {
  const taught = trace([
    step(0, { app: "gnome-calculator", target: { role: "button", label: "7" } }),
    step(1, { app: "gnome-calculator", target: { role: "button", label: "Add" } }),
    step(2, { action: "key", value: "Enter", app: "gnome-calculator" }),
  ]);

  it("runs every step in the window", async () => {
    const { fake, calls } = port(tree);
    expect(await replayTrace(taught, desktopReplayExecutor(fake), {})).toEqual({ status: "completed", done: 3 });
    expect(calls).toEqual(["click:e1:1", "click:e2:1", "press:Enter"]);
  });

  it("stops with missing_target when a button was renamed, and does nothing after it", async () => {
    const renamed = tree.map((element) => (element.id === "e2" ? { ...element, name: "Plus" } : element));
    const { fake, calls } = port(renamed);
    const result = await replayTrace(taught, desktopReplayExecutor(fake), {});
    expect(result).toMatchObject({ status: "stopped", at: 1, done: 1, reason: "missing_target" });
    expect(calls).toEqual(["click:e1:1"]);
  });

  it("stops with missing_target when the app window is not open", async () => {
    const { fake, calls } = port(tree, false);
    const result = await replayTrace(taught, desktopReplayExecutor(fake), {});
    expect(result).toMatchObject({ status: "stopped", at: 0, reason: "missing_target" });
    expect(calls).toEqual([]);
  });

  it("sends a key with no target to the window of the step before", async () => {
    const { fake, calls } = port(tree);
    const keys = trace([step(0, { action: "key", value: "Enter" })]);
    expect(await replayTrace(keys, desktopReplayExecutor(fake), {})).toEqual({ status: "completed", done: 1 });
    expect(calls).toEqual(["press:Enter"]);
  });

  it("clicks a recorded point only when nothing names the element", async () => {
    const { fake, calls } = port(tree);
    await replayTrace(trace([step(0, { target: { x: 10, y: 20 } })]), desktopReplayExecutor(fake), {});
    expect(calls).toEqual(["click:10,20:1"]);
  });
});
