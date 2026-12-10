import test from "node:test";
import assert from "node:assert/strict";
import { createComputerUsePipeline } from "../src/computer-use-pipeline.mjs";

const snapshot = (id, labels) => ({
  content: [{ type: "text", text: "ok" }],
  structuredContent: { app_name: "demo", window_title: "Actions", elements: labels.map((label, i) => ({ element_index: i, depth: 0, role: "button", label, element_token: `${id}:${i}` })) },
});

test("every driver call carries the same session, so an element token survives read then act", async () => {
  const sessions = [];
  const call = async (name, args) => {
    sessions.push([name, args.session]);
    if (name === "get_window_state") return snapshot("s1", ["First action", "Delete account"]);
    return { content: [{ type: "text", text: "clicked" }] };
  };
  const p = createComputerUsePipeline({ call });
  await p.run("get_window_state", { pid: 1, window_id: 2 });
  await p.run("click", { pid: 1, window_id: 2, element_token: "s1:1" });
  const ids = new Set(sessions.map(([, s]) => s));
  assert.equal(ids.size, 1, "one session across the read and the action, got: " + JSON.stringify(sessions));
  assert.ok([...ids][0], "the session must not be empty");
});
