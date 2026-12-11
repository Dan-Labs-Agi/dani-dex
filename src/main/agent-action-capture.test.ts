import { describe, expect, it } from "vitest";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TeachSnapshot } from "@openbot/contracts/ipc";
import { agentActionCapture } from "./agent-action-capture";

const roots: string[] = [];
async function directory(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "agent-capture-"));
  roots.push(root);
  return root;
}

const snapshot = (labels: string[]): TeachSnapshot => ({
  at: 1,
  app: "Firefox",
  window: "Inbox",
  elements: labels.map((label, index) => ({ id: `e${index}`, role: "button", label })),
  screenText: labels,
});

describe("agentActionCapture", () => {
  it("writes each action in the order the driver answered, with the window read after it", async () => {
    const root = await directory();
    const reads = [snapshot(["Send"]), snapshot(["Sent"])];
    let read = 0;
    const capture = agentActionCapture({
      directory: root,
      producedBy: () => "route-x",
      snapshot: async () => reads[Math.min(read++, reads.length - 1)] ?? null,
    });
    await capture.record({ tool: "click", pid: 7, windowId: 2, args: { element_token: "e0" }, at: 10 });
    await capture.record({ tool: "click", pid: 7, windowId: 2, args: { element_token: "e0" }, at: 20 });
    await capture.idle();
    const files = await readdir(root);
    expect(files).toHaveLength(1);
    const lines = (await readFile(join(root, files[0] ?? ""), "utf8")).trim().split("\n");
    expect(lines).toHaveLength(2);
    const first = JSON.parse(lines[0] ?? "{}");
    const second = JSON.parse(lines[1] ?? "{}");
    expect(first.step_index).toBe(0);
    expect(first.produced_by).toBe("route-x");
    expect(first.provider_id).toBeNull();
    expect(first.verification.verified).toBe(false);
    expect(second.step_index).toBe(1);
    expect(second.verification.verified).toBe(true);
  });

  it("starts a new session file when the user's instruction changes, and carries it", async () => {
    const root = await directory();
    const capture = agentActionCapture({ directory: root, snapshot: async () => snapshot(["Send"]) });
    capture.begin("Send the reply.", "agent-7");
    await capture.record({ tool: "click", pid: 7, windowId: 2, args: { element_token: "e0" }, at: 10 });
    await capture.idle();
    const firstSession = capture.sessionId();
    capture.begin("File the invoice.", "agent-7");
    await capture.record({ tool: "click", pid: 7, windowId: 2, args: { element_token: "e0" }, at: 20 });
    await capture.idle();
    expect(capture.sessionId()).not.toBe(firstSession);
    const files = await readdir(root);
    expect(files).toHaveLength(2);
    const texts = await Promise.all(files.map((name) => readFile(join(root, name), "utf8")));
    const first = texts.map((text) => JSON.parse(text.trim().split("\n")[0] ?? "{}"));
    const instructions = first.map((record) => record.instruction).sort();
    expect(instructions).toEqual(["File the invoice.", "Send the reply."]);
    expect(first.every((record) => record.agent_id === "agent-7")).toBe(true);
  });

  it("records nothing for a driver call that is not an action", async () => {
    const root = await directory();
    const capture = agentActionCapture({ directory: root, snapshot: async () => snapshot(["Send"]) });
    await capture.record({ tool: "get_window_state", pid: 7, windowId: 2, args: {}, at: 10 });
    await capture.idle();
    expect(await readdir(root)).toHaveLength(0);
  });
});

import { afterEach } from "vitest";
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
