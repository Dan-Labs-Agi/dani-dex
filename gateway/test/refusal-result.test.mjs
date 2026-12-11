// A driver refusal is an answer, not a crash. The driver exits non-zero and puts {code, hint} on
// stdout; that used to be rethrown, which killed a harness on element_bounds_unavailable instead of
// telling it to read the window again.
import test from "node:test";
import assert from "node:assert/strict";
import { createComputerUsePipeline } from "../src/computer-use-pipeline.mjs";

const thrower = (code, hint) => async (name) => {
  const e = new Error("Command failed: cua-driver call " + name);
  e.stdout = JSON.stringify({ code, hint, effect: "none" });
  throw e;
};

test("a driver refusal comes back as an error result naming the code, not a throw", async () => {
  const p = createComputerUsePipeline({ call: thrower("element_bounds_unavailable", "The element has no frame in this read") });
  const r = await p.run("click", { pid: 1, window_id: 2, element_token: "snap:9" });
  assert.equal(r.isError, true);
  assert.match(JSON.stringify(r), /element_bounds_unavailable/);
  assert.match(JSON.stringify(r), /no frame in this read/);
});

test("background_unavailable still escalates to foreground instead of returning a refusal", async () => {
  const calls = [];
  const call = async (name, args) => {
    if (name === "click") calls.push(args?.delivery_mode ?? "background");
    if (!args?.delivery_mode) { const e = new Error("refused"); e.stdout = JSON.stringify({ code: "background_unavailable" }); throw e; }
    return { structuredContent: { ok: true } };
  };
  const p = createComputerUsePipeline({ call });
  const r = await p.run("click", { pid: 1, window_id: 2, element_token: "snap:9" });
  assert.notEqual(r.isError, true);
  assert.deepEqual(calls, ["background", "foreground"]);
});

test("an error that is not a driver refusal is still thrown", async () => {
  const p = createComputerUsePipeline({ call: async () => { throw new Error("socket closed"); } });
  await assert.rejects(() => p.run("click", { pid: 1, window_id: 2, element_token: "snap:9" }), /socket closed/);
});
