import { describe, expect, test } from "bun:test";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TeachSnapshot } from "@openbot/contracts/ipc";
import { AgentActionLog, AgentActionRecorder, actionOf } from "./agent-action-log";

const snapshot = (labels: string[], extra: Partial<TeachSnapshot> = {}): TeachSnapshot => ({
  at: 1,
  app: "Firefox",
  window: "Inbox",
  width: 1280,
  height: 800,
  elements: labels.map((label, index) => ({ id: `e${index}`, role: "button", label, frame: [index, 0, index + 10, 10] })),
  screenText: labels,
  ...extra,
});

const dir = () => mkdtemp(join(tmpdir(), "agent-actions-"));

describe("AgentActionLog", () => {
  test("writes one raw json line per step, with the element list and the verdict", async () => {
    const directory = await dir();
    const log = new AgentActionLog(directory, { sessionId: "s1", producedBy: () => "test-model", instruction: "Send the reply." });
    const record = await log.append({
      action: { tool: "click", windowId: 4, args: { element_token: "e0" }, at: 100 },
      before: snapshot(["Send"]),
      after: snapshot(["Send", "Sent"], { window: "Inbox (1)" }),
    });
    expect(record.verified ?? record.verification.verified).toBe(true);
    expect(record.chosen_element_id).toBe("e0");
    expect(record.chosen_element_text).toBe("Send");
    expect(record.chosen_element_box).toEqual([0, 0, 10, 10]);
    expect(record.action).toEqual({ kind: "click" });
    expect(record.instruction).toBe("Send the reply.");
    expect(record.produced_by).toBe("test-model");
    expect(record.agent_id).toBeNull();
    expect(record.provider_id).toBeNull();
    expect(record.screen_text).toEqual(["Send", "Sent"]);
    expect(record.step_outcome).toBe("success");
    const lines = (await readFile(log.path, "utf8")).trim().split("\n");
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "{}")).toMatchObject({ session_id: "s1", step_index: 0, window_title: "Inbox (1)" });
  });

  test("text typed into a secret field is never written", async () => {
    const directory = await dir();
    const log = new AgentActionLog(directory, { sessionId: "s2", producedBy: () => "test-model" });
    const record = await log.append({
      action: { tool: "type_text", windowId: 4, args: { element_token: "e0", text: "hunter2" }, at: 100 },
      before: snapshot(["Password"]),
      after: snapshot(["Password"]),
    });
    expect(record.action.value).toBe("{{secret}}");
    expect(await readFile(log.path, "utf8")).not.toContain("hunter2");
  });

  test("a tool that changes nothing on screen is recorded as failed, with the reason", async () => {
    const directory = await dir();
    const log = new AgentActionLog(directory, { sessionId: "s3", producedBy: () => "test-model" });
    const record = await log.append({
      action: { tool: "click", windowId: 4, args: { element_token: "e0" }, at: 100 },
      before: snapshot(["Send"]),
      after: snapshot(["Send"]),
    });
    expect(record.verification.verified).toBe(false);
    expect(record.verification.observed).toContain("Nothing changed");
    expect(record.step_outcome).toBe("failed");
  });

  test("a tool outside the action set is not an action", async () => {
    expect(actionOf({ tool: "get_window_state", args: {}, at: 1 })).toEqual({ kind: "note" });
  });
});

describe("AgentActionRecorder", () => {
  test("reads the window after each action and compares it with the read before", async () => {
    const directory = await dir();
    const log = new AgentActionLog(directory, { sessionId: "s4", producedBy: () => "test-model" });
    const reads = [snapshot(["Send"]), snapshot(["Sent"])];
    let read = 0;
    const recorder = new AgentActionRecorder({
      log,
      snapshot: async () => reads[Math.min(read++, reads.length - 1)] ?? null,
    });
    const first = await recorder.record({ tool: "click", windowId: 9, args: { element_token: "e0" }, at: 10 });
    expect(first?.verification.verified).toBe(false);
    const second = await recorder.record({ tool: "click", windowId: 9, args: { element_token: "e0" }, at: 20 });
    expect(second?.verification.verified).toBe(true);
    expect(second?.step_index).toBe(1);
  });

  test("an action with no window, or one the driver does not act on, is not recorded", async () => {
    const directory = await dir();
    const log = new AgentActionLog(directory, { sessionId: "s5", producedBy: () => "test-model" });
    const recorder = new AgentActionRecorder({ log, snapshot: async () => snapshot(["Send"]) });
    expect(await recorder.record({ tool: "click", args: {}, at: 1 })).toBeNull();
    expect(await recorder.record({ tool: "list_windows", windowId: 3, args: {}, at: 2 })).toBeNull();
  });
});
