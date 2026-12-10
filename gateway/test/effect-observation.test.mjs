import test from "node:test";
import assert from "node:assert/strict";
import { createComputerUsePipeline } from "../src/computer-use-pipeline.mjs";

// The driver returns compact Markdown unless the caller asks for the element tree. An effect check
// that asks for the default payload gets no elements, cannot build a fingerprint, and reports
// unobserved for an action that plainly worked.
const snapshot = (id, label) => ({
  content: [],
  structuredContent: {
    snapshot_id: id,
    element_count: 1,
    elements: [{ element_index: 0, role: "button", label, element_token: id + ":0" }],
  },
});

test("the effect read-back asks for the element tree, so a change is seen rather than reported unobserved", async () => {
  const formats = [];
  let n = 0;
  let label = "before";
  const call = async (name, args) => {
    if (name === "get_window_state") {
      formats.push(args.tree_format);
      return snapshot("s" + ++n, label);
    }
    label = "after";
    return { content: [{ type: "text", text: "did it" }], structuredContent: snapshot("s" + n, label).structuredContent };
  };
  const p = createComputerUsePipeline({ call });
  const r = await p.run("click", { pid: 1, window_id: 2, element_token: "s1:0" });
  assert.notEqual(r.isError, true, p.text(r));
  assert.ok(formats.every((f) => f === "elements"), "every read the pipeline takes must ask for the element tree, got: " + JSON.stringify(formats));
  assert.equal(p.counters().changed, 1, "a page whose element tree changed must be counted as changed: " + JSON.stringify(p.counters()));
  assert.equal(p.counters().unobserved, 0, "nothing may be reported unobserved when both reads returned elements");
  assert.equal(p.text(r).includes("could not be read back"), false, "no unobserved note on a change that was seen");
});
