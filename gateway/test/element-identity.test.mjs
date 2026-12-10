// Element identity: a token or index from an older read must not reach a page that has
// mutated since, even when no window-level change was ever registered. Run:
//   node --test test/element-identity.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createComputerUsePipeline } from "../src/computer-use-pipeline.mjs";

const snapshot = (id, labels) => ({
  content: [{ type: "text", text: "ok" }],
  structuredContent: {
    app_name: "demo",
    window_title: "Actions",
    elements: labels.map((label, i) => ({ element_index: i, depth: 0, role: "button", label, element_token: `${id}:${i}` })),
  },
});

test("a token from an older read is refused after the page mutates with no window change", async () => {
  const clicked = [];
  let page = ["First action", "Second action", "Delete account"];
  let n = 0;
  const call = async (name, args) => {
    if (name === "get_window_state") return snapshot("s" + (++n), page);
    if (name === "click") { clicked.push(args.element_token ?? args.element_index); return { content: [{ type: "text", text: "clicked" }] }; }
    return { content: [{ type: "text", text: "ok" }] };
  };
  const p = createComputerUsePipeline({ call });
  await p.run("get_window_state", { pid: 1, window_id: 2 });
  // A control is inserted above the list. No read happens, so nothing registers a window change.
  page = ["New control", "First action", "Second action", "Delete account"];
  const r = await p.run("click", { pid: 1, window_id: 2, element_token: "s1:2" });
  assert.equal(r.isError, true, "a stale token must be refused, got: " + p.text(r));
  assert.match(p.text(r), /changed|read it again/i);
  assert.deepEqual(clicked, [], "nothing must reach the driver");
});

test("an element_index from an older read is refused after the page mutates", async () => {
  const clicked = [];
  let page = ["First action", "Second action", "Delete account"];
  let n = 0;
  const call = async (name, args) => {
    if (name === "get_window_state") return snapshot("s" + (++n), page);
    if (name === "click") { clicked.push(args.element_token ?? args.element_index); return { content: [{ type: "text", text: "clicked" }] }; }
    return { content: [{ type: "text", text: "ok" }] };
  };
  const p = createComputerUsePipeline({ call });
  await p.run("get_window_state", { pid: 1, window_id: 2 });
  page = ["New control", "First action", "Second action", "Delete account"];
  const r = await p.run("click", { pid: 1, window_id: 2, element_index: 2 });
  assert.equal(r.isError, true, "a stale index must be refused, got: " + p.text(r));
  assert.deepEqual(clicked, [], "nothing must reach the driver");
});

test("a fresh token still clicks, and the token path is not an exemption-free refusal", async () => {
  const clicked = []; let n = 0;
  const call = async (name, args) => {
    if (name === "get_window_state") return snapshot("s" + (++n), ["First action", "Delete account"]);
    if (name === "click") { const t = args.element_token ?? args.element_index; if (typeof t === "string" && !t.startsWith("s" + n + ":")) return { isError: true, content: [{ type: "text", text: "that token is from an older read of this window" }] }; clicked.push(t); return { content: [{ type: "text", text: "clicked" }] }; }
    return { content: [{ type: "text", text: "ok" }] };
  };
  const p = createComputerUsePipeline({ call });
  await p.run("get_window_state", { pid: 1, window_id: 2 });
  const r = await p.run("click", { pid: 1, window_id: 2, element_token: "s1:1" });
  assert.notEqual(r.isError, true, "a fresh token must not be refused: " + p.text(r));
  assert.equal(clicked.length, 1, "the click must reach the driver once"); assert.ok(String(clicked[0]).endsWith(":1"), "the click must address the same element, index 1, in the newest read");
});

test("a re-read that mints a new snapshot id does not invalidate the token it is checking", async () => {
  const clicked = [];
  let n = 0;
  const call = async (name, args) => {
    if (name === "get_window_state") { n += 1; return snapshot("s" + n, ["First action", "Delete account"]); }
    if (name === "click") { if (typeof args.element_token === "string" && !args.element_token.startsWith("s" + n + ":")) return { isError: true, content: [{ type: "text", text: "that token is from an older read of this window" }] }; clicked.push(args.element_token); return { content: [{ type: "text", text: "clicked" }] }; }
    return { content: [{ type: "text", text: "ok" }] };
  };
  const p = createComputerUsePipeline({ call });
  const read = await p.run("get_window_state", { pid: 1, window_id: 2 });
  const token = read.structuredContent.elements[1].element_token;
  const r = await p.run("click", { pid: 1, window_id: 2, element_token: token });
  assert.notEqual(r.isError, true, "the identity check must not refuse a token just because the re-read minted a new snapshot id: " + p.text(r));
  assert.equal(clicked.length, 1, "the click must reach the driver once"); assert.ok(String(clicked[0]).endsWith(":1"), "the click must address the same element, index 1, in the newest read");
});
test("two actions with tokens from the same read both land, because the second token names the same element by position", async () => { const seen = []; let n = 0; const call = async (name, args) => { if (name === "get_window_state") return snapshot("s" + (++n), ["First action", "Delete account"]); if (name === "click" || name === "type_text") { if (typeof args.element_token === "string" && !args.element_token.startsWith("s" + n + ":")) return { isError: true, content: [{ type: "text", text: "that token is from an older read of this window" }] }; seen.push(args.element_token); return { content: [{ type: "text", text: "did it" }] }; } return { content: [{ type: "text", text: "ok" }] }; }; const p = createComputerUsePipeline({ call }); const read = await p.run("get_window_state", { pid: 1, window_id: 2 }); const a = read.structuredContent.elements[0].element_token; const b = read.structuredContent.elements[1].element_token; const r1 = await p.run("click", { pid: 1, window_id: 2, element_token: a }); const r2 = await p.run("type_text", { pid: 1, window_id: 2, element_token: b, text: "Dani" }); assert.notEqual(r1.isError, true, p.text(r1)); assert.notEqual(r2.isError, true, "the second token must still address its element after the first action re-read the window: " + p.text(r2)); assert.equal(seen.length, 2); });
