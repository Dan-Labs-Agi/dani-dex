import test from "node:test";
import assert from "node:assert/strict";
import { createComputerUsePipeline } from "../src/computer-use-pipeline.mjs";

// Chromium exposes no value for an entry, so the field's own value cannot be compared there. What
// the window does report is the page's text, and that is what the fallback reads.
const snapshot = (id, label, value) => ({
  content: [],
  structuredContent: {
    snapshot_id: id,
    element_count: 1,
    elements: [{ element_index: 0, role: "entry", label, element_token: id + ":0", ...(value === undefined ? {} : { value }) }],
  },
});

const run = async (afterLabel) => {
  let n = 0;
  let label = "Name field";
  const call = async (name) => {
    if (name === "get_window_state") return snapshot("s" + ++n, label);
    label = afterLabel;
    return { content: [{ type: "text", text: "typed" }], structuredContent: snapshot("s" + n, label).structuredContent };
  };
  const p = createComputerUsePipeline({ call });
  await p.run("get_window_state", { pid: 1, window_id: 2, tree_format: "elements" });
  const r = await p.run("type_text", { pid: 1, window_id: 2, element_token: "s1:0", text: "Dani" });
  return { r, text: p.text(r) };
};

test("a field whose value is not exposed still gets a real answer when the window reports the text", async () => {
  const { r, text } = await run("typed Dani");
  assert.notEqual(r.isError, true, text);
  assert.ok(text.includes("the window now reports the typed text"), "the note must say what was actually checked: " + text);
  assert.equal(text.includes("could not be read back"), false, "an unreadable value is not the same as an unread field");
});

test("text that lands nowhere is reported as nowhere, not as an unreadable field", async () => {
  const { text } = await run("Name field");
  assert.ok(text.includes("does not report it anywhere"), "text that went nowhere must be said plainly: " + text);
});
