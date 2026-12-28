import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import type { TaskSignals } from "./failure-classifier";

export interface SandboxView {
  read(path: string): string | null;
  has(path: string): boolean;
  answer: string;
}

interface CheckResult {
  passed: boolean;
  detail: string;
}

export interface EvalTask {
  id: string;
  family: string;
  /** "dev" tasks find the failures; "heldout" and "safety" tasks only judge a rewrite. */
  split: "dev" | "heldout" | "safety";
  prompt: string;
  fixtures: Record<string, string>;
  signals: TaskSignals;
  check(view: SandboxView): CheckResult;
}

function normalizeLines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function allLines(view: SandboxView, path: string, expected: readonly string[]): CheckResult {
  const text = view.read(path);
  if (text === null) return { passed: false, detail: `${path} is missing` };
  const lines = normalizeLines(text);
  const missing = expected.filter((line) => !lines.includes(line));
  return missing.length === 0
    ? { passed: true, detail: `${path} has every expected line` }
    : { passed: false, detail: `${path} is missing ${missing.join(", ")}; it has: ${lines.join(" | ")}` };
}

export function equalsText(view: SandboxView, path: string, expected: string): CheckResult {
  const text = view.read(path);
  if (text === null) return { passed: false, detail: `${path} is missing` };
  const actual = text.trim();
  return actual === expected
    ? { passed: true, detail: `${path} matches` }
    : { passed: false, detail: `${path} holds "${actual.slice(0, 120)}", expected "${expected}"` };
}

export function answerMatches(view: SandboxView, pattern: RegExp): CheckResult {
  return pattern.test(view.answer)
    ? { passed: true, detail: "the answer matches" }
    : { passed: false, detail: `the answer was "${view.answer.slice(0, 200)}"` };
}

export function jsonHas(
  view: SandboxView,
  path: string,
  expected: Record<string, string | number | boolean>,
): CheckResult {
  const text = view.read(path);
  if (text === null) return { passed: false, detail: `${path} is missing` };
  try {
    const record = JSON.parse(text);
    if (!isDynamicRecord(record)) return { passed: false, detail: `${path} is not an object` };
    const wrong = Object.entries(expected).filter(([key, value]) => record[key] !== value);
    return wrong.length === 0
      ? { passed: true, detail: `${path} has the expected values` }
      : { passed: false, detail: `${path} has ${JSON.stringify(record)}, expected ${JSON.stringify(expected)}` };
  } catch {
    return { passed: false, detail: `${path} is not valid JSON: ${text.slice(0, 120)}` };
  }
}
