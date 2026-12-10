import { execFile } from "node:child_process";
// The planning turn, as one call. Swap the binary, the model or the parser here; the goal loop and the
// turn-end hook do not change. A plan that cannot be had throws, so a goal never starts on a guessed plan.
export const planPrompt = (goal) =>
  [
    `Goal: ${goal}`,
    "",
    "Write the plan as a short numbered list, one action per line, 3 to 6 steps, no preamble.",
    "Each line is one thing a computer-use agent can do with a browser or a desktop window.",
  ].join("\n");

export const parsePlan = (text) =>
  String(text ?? "")
    .split("\n")
    .map((l) => l.match(/^\s*(?:\d+[.)]|[-*])\s+(.+)$/)?.[1]?.trim())
    .filter((s) => s && s.length > 3)
    .slice(0, 6);

export function modelPlanStep({ bin = process.env.DANI_OPENCODE_BIN ?? "opencode", model = process.env.DANI_PLAN_MODEL ?? "opencode/big-pickle", timeoutMs = 120_000, env = process.env } = {}) {
  return async (goal) => {
    const out = await new Promise((resolve, reject) => {
      execFile(
        bin,
        ["run", planPrompt(goal), "--model", model],
        { timeout: timeoutMs, env, maxBuffer: 4 * 1024 * 1024 },
        (err, stdout, stderr) => {
          if (err) return reject(new Error(`plan call failed (${model}): ${String(stderr || err.message).slice(0, 300)}`));
          resolve(stdout);
        },
      );
    });
    const steps = parsePlan(out);
    if (steps.length === 0) throw new Error(`plan call returned no steps (${model}): ${String(out).slice(0, 200)}`);
    return steps;
  };
}
