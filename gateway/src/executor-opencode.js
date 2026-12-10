import { finishTask } from "./receipts.js";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { GoalLoop } from "./goal-loop.mjs";
// opencode serve executor: durable tasks (run) and direct conversation (chat).
export class OpenCodeExecutor {
  constructor({ baseUrl, memoryFile, memory, planStep = null, goalDir = null, pollMs = 2000, maxGoalAttempts = 12 } = {}) {
    this.baseUrl = baseUrl?.replace(/\/$/, "");
    this.memory = memory;
    this.available = Boolean(baseUrl);
    // The planning turn is one swappable call. A route that can plan replaces it; nothing else in the
    // goal path changes when that happens.
    this.planStep = planStep;
    // When a goal directory is set, a durable task runs as a goal: plan once, then keep turning until the
    // record says done, blocked or exhausted. Without it the executor behaves exactly as before.
    this.goalDir = goalDir;
    this.pollMs = pollMs;
    this.maxGoalAttempts = maxGoalAttempts;
    this.lastGoalFile = null;
  }
  async #api(path, body) {
    const res = await fetch(this.baseUrl + path, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(`opencode ${path}: ${res.status}`);
    return res.json();
  }
  async #runPrompt(text, onTool) {
    const session = await this.#api("/session", {});
    const sid = session.id ?? session.sessionID;
    await this.#api(`/session/${sid}/message`, {
      parts: [{ type: "text", text: (this.memory?.prompt() ?? "") + text }],
    });
    const deadline = Date.now() + 10 * 60 * 1000;
    let answer = "";
    const toolsUsed = [];
    for (;;) {
      if (Date.now() > deadline) throw new Error("opencode turn timed out");
      await new Promise((r) => setTimeout(r, this.pollMs));
      const msgs = await this.#api(`/session/${sid}/message`);
      const list = Array.isArray(msgs) ? msgs : msgs.messages ?? [];
      let busy = false;
      const failed = list.find((m) => (m.info ?? m).role === "assistant" && (m.info ?? m).error);
      if (failed) throw new Error(`agent runtime error: ${(failed.info ?? failed).error?.data?.statusCode ?? "unknown"}`);
      for (const m of list) {
        const parts = m.parts ?? m.message?.parts ?? [];
        for (const p of parts) {
          if (p.type === "tool") {
            const name = p.tool ?? p.name ?? "tool";
            if (!toolsUsed.some((u) => u.id === (p.callID ?? p.id))) {
              toolsUsed.push({ id: p.callID ?? p.id, tool: name, input: p.state?.input ?? {} });
              onTool?.(name);
            }
            if (!["completed", "error"].includes(p.state?.status)) busy = true;
          }
          if (p.type === "text" && p.text && (m.info ?? m).role === "assistant") answer = p.text;
        }
        if ((m.info ?? m).role === "assistant" && !((m.info ?? m).finish ?? "done")) busy = true;
      }
      const lastAssistant = [...list].reverse().find((m) => ((m.info ?? m).role === "assistant"));
      const finish = lastAssistant ? (lastAssistant.info ?? lastAssistant).finish : null;
      if (answer && !busy && finish) break;
      if (answer && !busy && list.length && (lastAssistant?.info ?? lastAssistant)?.time?.completed) break;
      if (answer && !busy && finish !== null) break;
    }
    await this.#api(`/session/${sid}`, undefined).catch(() => {});
    await fetch(`${this.baseUrl}/session/${sid}`, { method: "DELETE" }).catch(() => {});
    return { answer: answer || "(no answer)", toolsUsed };
  }

  // One call, replaceable. The default is the model itself: ask for a short numbered plan and take the
  // numbered lines back. If no plan can be had the goal does not start, because a goal with a guessed
  // plan is worse than a goal that says it could not plan.
  async #planWithModel(goal) {
    const ask = [
      `Goal: ${goal}`,
      "",
      "Write the plan as a short numbered list, one action per line, 3 to 6 steps, no preamble.",
      "Each line is one thing you can do with the tools you have.",
    ].join("\n");
    const { answer } = await this.#runPrompt(ask);
    const steps = String(answer)
      .split("\n")
      .map((l) => l.match(/^\s*(?:\d+[.)]|[-*])\s+(.+)$/)?.[1]?.trim())
      .filter(Boolean);
    if (steps.length === 0) throw new Error("planning returned no steps");
    return steps;
  }
  async planFor(goal) {
    if (this.planStep) return await this.planStep(goal);
    return await this.#planWithModel(goal);
  }

  // What a turn reports back, read off its own words. A step counts as done only when the turn names an
  // id the loop issued; anything else lands in the record as ignored.
  parseTurn(answer) {
    const text = String(answer ?? "");
    const json = text.match(/\{[^{}]*"(?:done|blocked)"[^{}]*\}/s);
    if (json) {
      try {
        const o = JSON.parse(json[0]);
        return {
          done: Array.isArray(o.done) ? o.done.map(String) : [],
          blocked: o.blocked ?? null,
          step: o.step ?? null,
          note: o.note ?? null,
        };
      } catch {}
    }
    const done = [...text.matchAll(/\b(s\d+)\b[^\n]{0,60}?\b(?:done|finished|complete)\b/gi)].map((m) => m[1]);
    const line = text.split("\n").find((l) => /\bblocked\b/i.test(l));
    return { done: [...new Set(done)], blocked: line ? line.trim() : null, note: text.slice(0, 300) };
  }

  // The goal path: plan once, then re-prompt at the end of every turn from the record.
  async runGoal(goal, { onTool } = {}) {
    if (!this.goalDir) throw new Error("runGoal needs a goalDir");
    const plan = await this.planFor(goal);
    mkdirSync(this.goalDir, { recursive: true });
    const file = join(this.goalDir, `goal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.json`);
    this.lastGoalFile = file;
    const loop = new GoalLoop({
      file,
      maxAttempts: this.maxGoalAttempts,
      runTurn: async (turn) => this.parseTurn((await this.#runPrompt(turn.prompt, onTool)).answer),
    });
    loop.start({ goal, plan });
    return await loop.run();
  }

  async run(store, id) {
    const t = store.get(id);
    if (!t) return;
    store.update(id, { state: "running" }, "agent started");
    try {
      if (this.goalDir) {
        const rec = await this.runGoal(t.input.task, { onTool: (tool) => store.log(id, `used ${tool}`) });
        const done = rec.steps.filter((s) => s.status === "done").length;
        const answer = [
          `Goal ${rec.state}: ${done}/${rec.steps.length} steps done.`,
          rec.blocked ? `Blocked: ${rec.blocked.reason}` : "",
        ].filter(Boolean).join(" ");
        finishTask(store, id, answer, []);
        store.update(id, { state: rec.state === "done" ? "done" : rec.state, goal: { id: rec.id, state: rec.state, steps: rec.steps, file: this.lastGoalFile } });
        return;
      }
      const { answer, toolsUsed } = await this.#runPrompt(t.input.task, (tool) =>
        store.log(id, `used ${tool}`),
      );
      finishTask(store, id, answer, toolsUsed);
    } catch (err) {
      store.update(id, { state: "failed", error: String(err?.message ?? err) }, "failed");
    }
  }
  async chat(text) {
    const { answer } = await this.#runPrompt(text);
    return answer;
  }
}
