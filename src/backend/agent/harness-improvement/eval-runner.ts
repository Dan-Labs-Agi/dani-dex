import type { EvalTask } from "./eval-set";
import type { ModelRoute } from "./model-route";
import { RunRecorder } from "./recorder";
import { Sandbox } from "./sandbox";
import type { TrajectoryStore } from "./trajectory-store";
import type { RunRecord } from "./types";

export interface ArtefactTexts {
  /** Composite version, e.g. "prompt@3+skill@2". */
  version: string;
  systemPrompt: string;
  skill: { id: string; text: string } | null;
  toolHints: Record<string, string>;
}

export const BASELINE_ARTEFACTS: ArtefactTexts = {
  version: "prompt@1",
  systemPrompt:
    "You are a task agent working in a small sandbox workspace. Use the tools to do the task, then answer the user.",
  skill: null,
  toolHints: {},
};

export const DEFAULT_MAX_STEPS = 8;

export interface RunEvalOptions {
  task: EvalTask;
  artefacts: ArtefactTexts;
  route: ModelRoute;
  store: TrajectoryStore;
  agentId?: string;
  maxSteps?: number;
}

/** Builds the system prompt the model sees from the current artefacts. */
export function composeSystemPrompt(artefacts: ArtefactTexts, toolSummaries: readonly string[]): string {
  const parts = [
    artefacts.systemPrompt.trim(),
    ["## Tools", ...toolSummaries.map((line) => `- ${line}`)].join("\n"),
    [
      "## How to call a tool",
      "Reply with exactly one JSON object and nothing else.",
      'To call a tool: {"tool": "<name>", "args": {...}}',
      'When the task is done: {"tool": "finish", "args": {"answer": "<what the user reads>"}}',
      "You get each result back as the next message.",
    ].join("\n"),
  ];
  const hints = Object.entries(artefacts.toolHints).filter(([, text]) => text.trim().length > 0);
  if (hints.length > 0) {
    parts.push(["## Tool notes", ...hints.map(([tool, text]) => `- ${tool}: ${text}`)].join("\n"));
  }
  if (artefacts.skill && artefacts.skill.text.trim().length > 0) {
    parts.push([`## Learned skill: ${artefacts.skill.id}`, artefacts.skill.text.trim()].join("\n"));
  }
  return parts.join("\n\n");
}

export interface ParsedCall {
  tool: string;
  args: unknown;
}

/** Reads the first JSON object in the model's reply that names a tool. */
export function parseCall(text: string): ParsedCall | null {
  for (const candidate of jsonObjects(text)) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (typeof parsed !== "object" || parsed === null) continue;
      const record = parsed as Record<string, unknown>;
      const tool = record.tool ?? record.name ?? record.action;
      if (typeof tool !== "string" || tool.length === 0) continue;
      const args = record.args ?? record.arguments ?? record.input ?? {};
      return { tool, args };
    } catch {
      continue;
    }
  }
  return null;
}

function jsonObjects(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === "{") {
      if (depth === 0) start = i;
      depth += 1;
      continue;
    }
    if (char === "}") {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        out.push(text.slice(start, i + 1));
        start = -1;
      }
      if (depth < 0) depth = 0;
    }
  }
  return out;
}

/**
 * Runs one task end to end: model turn, tool call, result, repeat, then the
 * task's check. Every step is recorded, so the run can be scored and clustered.
 */
export async function runEvalTask(options: RunEvalOptions): Promise<RunRecord> {
  const { task, artefacts, route, store } = options;
  const maxSteps = options.maxSteps ?? DEFAULT_MAX_STEPS;
  const sandbox = new Sandbox(task.fixtures);
  const recorder = new RunRecorder(store, {
    agentId: options.agentId ?? "harness-eval",
    taskId: task.id,
    taskText: task.prompt,
    model: route.model,
    route: route.name,
    artefacts: {
      systemPromptVersion: artefacts.version,
      skillVersions: artefacts.skill ? { [artefacts.skill.id]: artefacts.version } : {},
    },
    meta: { family: task.family, split: task.split },
  });

  const system = composeSystemPrompt(
    artefacts,
    sandbox.tools.map((tool) => tool.summary),
  );
  const messages: { role: "system" | "user" | "assistant"; content: string }[] = [
    { role: "system", content: system },
    { role: "user", content: task.prompt },
  ];

  let answer: string | null = null;
  let reason = "the step budget ran out before the agent finished";
  try {
    for (let step = 0; step < maxSteps; step += 1) {
      const reply = await route.complete(messages, { temperature: 0, maxTokens: 600 });
      const call = parseCall(reply);
      if (!call) {
        recorder.step({ kind: "model", raw: reply, ok: false, errorText: "invalid call: no JSON tool object in the reply" });
        messages.push({ role: "assistant", content: reply });
        messages.push({
          role: "user",
          content: 'That was not a tool call. Reply with exactly one JSON object, like {"tool": "read_file", "args": {"path": "notes.md"}}.',
        });
        continue;
      }
      if (call.tool === "finish") {
        const finished = typeof call.args === "object" && call.args !== null ? (call.args as { answer?: unknown }).answer : undefined;
        answer = typeof finished === "string" ? finished : "";
        recorder.step({ kind: "tool", tool: "finish", args: call.args, ok: true, resultText: answer, raw: reply });
        break;
      }
      const started = Date.now();
      const result = sandbox.run(call.tool, call.args);
      recorder.step({
        kind: "tool",
        tool: call.tool,
        args: call.args,
        ok: result.ok,
        resultText: result.text,
        errorText: result.ok ? undefined : result.text,
        durationMs: Date.now() - started,
        raw: reply,
      });
      messages.push({ role: "assistant", content: reply });
      messages.push({ role: "user", content: `Result of ${call.tool}: ${result.text}` });
    }

    const check = task.check({ read: (path) => sandbox.readText(path), has: (path) => sandbox.has(path), answer: answer ?? "" });
    const record = recorder.finish({
      status: check.passed ? "success" : "failure",
      outcome: { passed: check.passed, reason: check.detail },
      finalAnswer: answer,
    });
    reason = check.detail;
    return record;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return recorder.finish({ status: "abandoned", outcome: { passed: false, reason: message }, finalAnswer: answer });
  } finally {
    sandbox.dispose();
    void reason;
  }
}
