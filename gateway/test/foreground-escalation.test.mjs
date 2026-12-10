import test from "node:test";
import assert from "node:assert/strict";
import { createComputerUsePipeline } from "../src/computer-use-pipeline.mjs";

const snapshot = (id) => ({
  content: [],
  structuredContent: {
    snapshot_id: id,
    element_count: 2,
    elements: [
      { element_index: 0, role: "button", label: "One", element_token: id + ":0" },
      { element_index: 1, role: "button", label: "Two", element_token: id + ":1" },
    ],
  },
});

const refusing = (code) => {
  const e = new Error("refused: " + code);
  e.stdout = JSON.stringify({ code, status: "refused" });
  return e;
};

// Chromium refuses a synthetic click sent to a window without the input focus, and accepts the same
// click once it has been activated. The fake refuses exactly that way and in no other case.
const chromium = ({ acceptForeground = true } = {}) => {
  const modes = [];
  let n = 0;
  const call = async (name, args) => {
    modes.push([name, args.delivery_mode ?? "background"]);
    if (name === "get_window_state") return snapshot("s" + ++n);
    if (args.delivery_mode !== "foreground") throw refusing("background_unavailable");
    if (!acceptForeground) throw refusing("background_unavailable");
    return { content: [{ type: "text", text: "did it" }], structuredContent: snapshot("s" + n).structuredContent };
  };
  return { call, modes };
};

test("a window that accepts background input is acted on in the background, with no escalation", async () => {
  const modes = [];
  let n = 0;
  const call = async (name, args) => {
    modes.push([name, args.delivery_mode ?? "background"]);
    if (name === "get_window_state") return snapshot("s" + ++n);
    return { content: [{ type: "text", text: "did it" }], structuredContent: snapshot("s" + n).structuredContent };
  };
  const p = createComputerUsePipeline({ call });
  const r = await p.run("click", { pid: 1, window_id: 2, element_token: "s1:1" });
  assert.notEqual(r.isError, true, p.text(r));
  assert.equal(p.counters().foregroundEscalations, 0, "nothing may be escalated when the background route works");
  assert.equal(modes.some(([, mode]) => mode === "foreground"), false, "no call may take focus");
  assert.equal(p.text(r).includes("delivered in the foreground"), false, "no foreground note when nothing was escalated");
});

test("a window that refuses background input is acted on in the foreground, and the result says so", async () => {
  const { call } = chromium();
  const p = createComputerUsePipeline({ call });
  const r = await p.run("click", { pid: 1, window_id: 2, element_token: "s1:1" });
  assert.notEqual(r.isError, true, "a window that refuses background input must still be acted on: " + p.text(r));
  assert.equal(p.counters().foregroundEscalations, 1, "the escalation must be counted once, because it takes focus");
  assert.ok(p.text(r).includes("delivered in the foreground"), "the result must say focus was taken: " + p.text(r));
});

test("when both the background route and the foreground escalation are refused, the caller sees the refusal", async () => {
  const { call } = chromium({ acceptForeground: false });
  const p = createComputerUsePipeline({ call });
  await assert.rejects(() => p.run("click", { pid: 1, window_id: 2, element_token: "s1:1" }), /background_unavailable/);
});
