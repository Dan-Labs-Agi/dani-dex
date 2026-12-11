// Reading a value off the screen. The accessibility tree does not carry an entry's value in
// Chromium, so the pipeline reads it the way a person would: select all, copy, look at the
// clipboard, and put the person's own clipboard back.
import test from "node:test";
import assert from "node:assert/strict";
import { createComputerUsePipeline } from "../src/computer-use-pipeline.mjs";

const makeDriver = (copied) => {
  const calls = [];
  let clip = "someone-elses-text";
  const call = async (name, args) => {
    calls.push({ name, args });
    if (name === "clipboard_read") return { structuredContent: { text: clip, types: ["text/plain"], privacy_sensitive: true } };
    if (name === "clipboard_write") { clip = String(args?.text ?? ""); return { structuredContent: { written: true } }; }
    if (name === "press_key" && String(args?.key).toLowerCase() === "ctrl+c" && copied !== null) { clip = copied; return { structuredContent: {} }; }
    return { structuredContent: {} };
  };
  return { call, calls, clip: () => clip };
};

test("read_text returns the field's value and puts the person's clipboard back", async () => {
  const d = makeDriver("AB12CD34");
  const p = createComputerUsePipeline({ call: d.call });
  const r = await p.run("read_text", { pid: 1, window_id: 2, element_token: "snap:3" });
  assert.equal(r.structuredContent.text, "AB12CD34");
  assert.equal(d.clip(), "someone-elses-text");
  const keys = d.calls.filter((c) => c.name === "press_key").map((c) => c.args.key);
  assert.deepEqual(keys, ["ctrl+a", "ctrl+c"]);
  assert.match(JSON.stringify(r), /Copied from the focused element/);
});

test("read_text returns unknown, not a stale value, when the copy never reaches the clipboard", async () => {
  const d = makeDriver(null);
  const p = createComputerUsePipeline({ call: d.call });
  const r = await p.run("read_text", { pid: 1, window_id: 2, element_token: "snap:3" });
  assert.equal(r.isError, true);
  assert.match(JSON.stringify(r), /copy did not reach the clipboard/);
  assert.equal(d.clip(), "someone-elses-text");
});

test("read_text says the field was empty rather than returning a confident blank", async () => {
  const d = makeDriver("");
  const p = createComputerUsePipeline({ call: d.call });
  const r = await p.run("read_text", { pid: 1, window_id: 2, element_token: "snap:3" });
  assert.match(JSON.stringify(r), /field is empty or the focus was not in it/);
});

test("read_text flags a multi-line copy as the page rather than the field", async () => {
  const d = makeDriver("line one\nline two");
  const p = createComputerUsePipeline({ call: d.call });
  const r = await p.run("read_text", { pid: 1, window_id: 2, element_token: "snap:3" });
  assert.match(JSON.stringify(r), /several lines/);
});

test("read_text refuses without a window instead of guessing one", async () => {
  const d = makeDriver("x");
  const p = createComputerUsePipeline({ call: d.call });
  const r = await p.run("read_text", {});
  assert.equal(r.isError, true);
});
