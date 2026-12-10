// The goal loop turns over on its own: one goal in, turns until the record says done, blocked or
// exhausted. No model is involved here; the runTurn stub stands in for one.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GoalLoop } from "../src/goal-loop.mjs";

const stub = (behaviour) => {
  const prompts = [];
  const runTurn = async (turn) => { prompts.push(turn.prompt); return behaviour(turn, prompts.length); };
  return { runTurn, prompts };
};

test("a three step goal finishes in three turns, and every prompt carries the goal and what is left", async () => {
  const { runTurn, prompts } = stub((turn) => ({ done: [turn.remaining[0]] }));
  const loop = new GoalLoop({ runTurn });
  loop.start({ goal: "Apply to one open paid listing", plan: ["find listings", "pick one", "fill the application"] });
  const rec = await loop.run();
  assert.equal(rec.state, "done");
  assert.equal(rec.attempts, 3);
  assert.equal(prompts.length, 3);
  assert.match(prompts[0], /Goal: Apply to one open paid listing/);
  assert.match(prompts[2], /Already finished:\n- done: find listings\n- done: pick one/);
  assert.match(prompts[2], /s3: fill the application/);
});

test("a blocked step stops the loop and the reason is on the record", async () => {
  const { runTurn, prompts } = stub((turn, n) => (n === 2 ? { done: [], blocked: "the listing closed", step: "s2" } : { done: [turn.remaining[0]] }));
  const loop = new GoalLoop({ runTurn });
  loop.start({ goal: "Apply to one open paid listing", plan: ["find listings", "pick one", "fill the application"] });
  const rec = await loop.run();
  assert.equal(rec.state, "blocked");
  assert.equal(rec.attempts, 2);
  assert.equal(prompts.length, 2);
  assert.match(rec.blocked.reason, /the listing closed/);
  assert.equal(rec.steps[2].status, "pending");
});

test("a turn that never finishes ends exhausted, not done", async () => {
  const { runTurn } = stub(() => ({ done: [], note: "still thinking" }));
  const loop = new GoalLoop({ runTurn, maxAttempts: 4 });
  loop.start({ goal: "Apply to one open paid listing", plan: ["find listings"] });
  const rec = await loop.run();
  assert.equal(rec.state, "exhausted");
  assert.equal(rec.attempts, 4);
  assert.equal(rec.steps[0].status, "pending");
});

test("a step id the loop never issued is not counted as progress", async () => {
  // The prompt lists every unfinished step, so the guard is against an id that is not on the list at
  // all: a typo, a hallucinated step, or a step already marked done.
  const { runTurn } = stub((turn, n) => (n === 1 ? { done: ["s9"] } : { done: [turn.remaining[0]] }));
  const loop = new GoalLoop({ runTurn, maxAttempts: 6 });
  loop.start({ goal: "g", plan: ["one", "two", "three"] });
  const rec = await loop.run();
  assert.equal(rec.history[0].done.length, 0);
  assert.deepEqual(rec.history[0].ignored, ["s9"]);
  assert.equal(rec.state, "done");
  assert.equal(rec.attempts, 4);
});

test("the record is on disk after every turn and reloads with its history", async () => {
  const dir = mkdtempSync(join(tmpdir(), "goal-"));
  const file = join(dir, "goal.json");
  const { runTurn } = stub((turn) => ({ done: [turn.remaining[0]] }));
  const loop = new GoalLoop({ file, runTurn });
  loop.start({ goal: "g", plan: ["one", "two"] });
  await loop.run();
  const onDisk = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(onDisk.state, "done");
  assert.equal(onDisk.history.length, 2);
  const reloaded = GoalLoop.load(file);
  assert.equal(reloaded.steps.every((s) => s.status === "done"), true);
});
