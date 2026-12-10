// A goal, not a step list: the person hands one goal and the loop keeps turning until the goal is
// done or something real stops it. Three parts, and the third is the one usually missing: a
// persisted record with the plan and what is left, a prompt rebuilt from that record at the end of
// every turn, and a stop condition that is a fact about the record rather than the model's opinion
// that it feels finished.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const TERMINAL = new Set(["done", "blocked", "exhausted"]);

export class GoalLoop {
  constructor({ file = null, runTurn, maxAttempts = 12, now = () => Date.now() } = {}) {
    if (typeof runTurn !== "function") throw new Error("GoalLoop needs a runTurn function");
    this.file = file;
    this.runTurn = runTurn;
    this.maxAttempts = maxAttempts;
    this.now = now;
    this.record = null;
  }

  start({ goal, plan }) {
    if (!goal || typeof goal !== "string" || !goal.trim()) throw new Error("a goal is required");
    const steps = (Array.isArray(plan) ? plan : []).filter((s) => typeof s === "string" && s.trim());
    if (steps.length === 0) throw new Error("a plan with at least one step is required");
    this.record = {
      id: "goal-" + Math.random().toString(36).slice(2, 10),
      goal: goal.trim(),
      steps: steps.map((text, i) => ({ id: "s" + (i + 1), text: text.trim(), status: "pending" })),
      attempts: 0,
      state: "running",
      history: [],
      createdAt: this.now(),
      updatedAt: this.now(),
    };
    this.save();
    return this.record;
  }

  remaining() {
    return (this.record?.steps ?? []).filter((s) => s.status === "pending");
  }

  done() {
    return (this.record?.steps ?? []).filter((s) => s.status === "done");
  }

  // The prompt is rebuilt from the record every turn, so a long goal does not depend on the model
  // remembering what it has already finished.
  prompt() {
    if (!this.record || this.record.state !== "running") return null;
    const done = this.done().map((s) => `- done: ${s.text}`).join("\n") || "- nothing yet";
    const left = this.remaining().map((s) => `- ${s.id}: ${s.text}`).join("\n");
    return [
      `Goal: ${this.record.goal}`,
      "",
      "Already finished:",
      done,
      "",
      "Still to do:",
      left,
      "",
      "Do the next unfinished step now. When a step is finished, say which step id is done. If a step cannot be done by a route you are allowed to use, say it is blocked and why, and stop.",
    ].join("\n");
  }

  apply(out) {
    const asked = new Set(this.remaining().map((s) => s.id));
    const reported = Array.isArray(out?.done) ? out.done : [];
    // Only a step the loop actually asked for can be marked done: a turn that reports progress on
    // something else is not progress, and silently accepting it is how a goal loop lies.
    const accepted = reported.filter((id) => asked.has(id));
    for (const step of this.record.steps) if (accepted.includes(step.id)) step.status = "done";
    if (out?.blocked) {
      this.record.state = "blocked";
      this.record.blocked = { reason: String(out.blocked), step: out.step ?? null, at: this.now() };
    } else if (this.remaining().length === 0) {
      this.record.state = "done";
    } else if (this.record.attempts >= this.maxAttempts) {
      this.record.state = "exhausted";
    }
    this.record.history.push({ at: this.now(), done: accepted, ignored: reported.filter((id) => !asked.has(id)), note: out?.note ?? null, state: this.record.state });
    this.record.updatedAt = this.now();
  }

  async turn() {
    const prompt = this.prompt();
    if (!prompt) return { state: this.record?.state ?? "idle", turns: this.record?.attempts ?? 0 };
    this.record.attempts += 1;
    const out = await this.runTurn({ goal: this.record.goal, prompt, remaining: this.remaining().map((s) => s.id) });
    this.apply(out);
    this.save();
    return { state: this.record.state, turns: this.record.attempts };
  }

  // Keep turning until a terminal fact, never until a model says it is finished.
  async run() {
    if (!this.record) throw new Error("start a goal before running it");
    while (!TERMINAL.has(this.record.state)) {
      const before = this.record.attempts;
      await this.turn();
      if (this.record.attempts === before) break;
    }
    return this.record;
  }

  save() {
    if (!this.file || !this.record) return;
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, JSON.stringify(this.record, null, 2));
  }

  static load(file) {
    return JSON.parse(readFileSync(file, "utf8"));
  }
}
