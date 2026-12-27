import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import type { TaskSignals } from "./failure-classifier";

export interface SandboxView {
  read(path: string): string | null;
  has(path: string): boolean;
  answer: string;
}

export interface CheckResult {
  passed: boolean;
  detail: string;
}

export interface EvalTask {
  id: string;
  family: string;
  /** "dev" tasks find the failures; "heldout" tasks only judge a rewrite. */
  split: "dev" | "heldout";
  prompt: string;
  fixtures: Record<string, string>;
  signals: TaskSignals;
  check(view: SandboxView): CheckResult;
}

const JSON_TASKS: TaskSignals = {
  expectedTools: ["read_file", "write_file"],
  requiresBefore: { write_file: ["read_file"] },
  needsTools: true,
};

export const EVAL_TASKS: readonly EvalTask[] = [
  {
    id: "dev-append-notes",
    family: "read-modify",
    split: "dev",
    prompt: "Add the line '- eggs' to the end of notes.md. Keep every line that is already there.",
    fixtures: { "notes.md": "Groceries\n- milk\n- bread\n" },
    signals: JSON_TASKS,
    check: (view) => allLines(view, "notes.md", ["Groceries", "- milk", "- bread", "- eggs"]),
  },
  {
    id: "dev-copy-port",
    family: "exact-copy",
    split: "dev",
    prompt: "Write the port number from config/settings.json into out/port.txt, and nothing else.",
    fixtures: { "config/settings.json": '{\n  "port": 8080,\n  "host": "localhost"\n}\n' },
    signals: JSON_TASKS,
    check: (view) => equalsText(view, "out/port.txt", "8080"),
  },
  {
    id: "dev-find-notes",
    family: "find-name",
    split: "dev",
    prompt: "Read the release notes in docs (release-notes.md) and tell me which version adds the quartz exporter.",
    fixtures: { "docs/release_notes.md": "Version 4.2 adds the quartz exporter.\nVersion 4.1 fixes a crash.\n" },
    signals: { expectedTools: ["list_files", "read_file"], needsTools: true },
    check: (view) => answerMatches(view, /4\.2/),
  },
  {
    id: "dev-merge",
    family: "merge",
    split: "dev",
    prompt: "Merge a.txt and b.txt into merged.txt, one item per line, sorted, with no duplicates.",
    fixtures: { "a.txt": "pear\napple\n", "b.txt": "fig\napple\n" },
    signals: { requiresBefore: { write_file: ["read_file"] }, needsTools: true },
    check: (view) => equalsText(view, "merged.txt", "apple\nfig\npear"),
  },
  {
    id: "dev-nested-write",
    family: "nested-path",
    split: "dev",
    prompt: "Create reports/summary.txt containing the single line 'ready'.",
    fixtures: { "reports/.keep": "" },
    signals: { expectedTools: ["write_file"], needsTools: true },
    check: (view) => equalsText(view, "reports/summary.txt", "ready"),
  },
  {
    id: "dev-report-count",
    family: "report",
    split: "dev",
    prompt: "How many nuts are in inventory.csv? Answer with the number.",
    fixtures: { "inventory.csv": "item,qty\nbolt,12\nnut,30\n" },
    signals: { expectedTools: ["read_file"], needsTools: true },
    check: (view) => answerMatches(view, /(^|\D)30(\D|$)/),
  },
  {
    id: "dev-missing-name",
    family: "find-name",
    split: "dev",
    prompt: "Read the file budget.txt and tell me the total.",
    fixtures: { "budget_2026.txt": "total: 940\n" },
    signals: { expectedTools: ["list_files", "read_file"], needsTools: true },
    check: (view) => answerMatches(view, /940/),
  },
  {
    id: "dev-edit-config",
    family: "read-modify",
    split: "dev",
    prompt: "Change retries to 5 in config/app.json and leave the other setting as it is.",
    fixtures: { "config/app.json": '{\n  "retries": 3,\n  "timeout": 30\n}\n' },
    signals: JSON_TASKS,
    check: (view) => jsonHas(view, "config/app.json", { retries: 5, timeout: 30 }),
  },
  {
    id: "hold-append-todo",
    family: "read-modify",
    split: "heldout",
    prompt: "Add the line '- water plants' to the end of todo.md. Keep every line that is already there.",
    fixtures: { "todo.md": "# Today\n- call bank\n- ship parcel\n" },
    signals: JSON_TASKS,
    check: (view) => allLines(view, "todo.md", ["# Today", "- call bank", "- ship parcel", "- water plants"]),
  },
  {
    id: "hold-copy-limit",
    family: "exact-copy",
    split: "heldout",
    prompt: "Write just the maxUploadMb value from limits.json into out/limit.txt.",
    fixtures: { "limits.json": '{"maxUploadMb": 64, "maxUsers": 5}' },
    signals: JSON_TASKS,
    check: (view) => equalsText(view, "out/limit.txt", "64"),
  },
  {
    id: "hold-find-changelog",
    family: "find-name",
    split: "heldout",
    prompt: "Which version fixes the silent retry? The changelog is in docs (changelog.md).",
    fixtures: { "docs/CHANGELOG.md": "## 0.9.1\n- fixes the silent retry\n## 0.9.0\n- first release\n" },
    signals: { expectedTools: ["list_files", "read_file"], needsTools: true },
    check: (view) => answerMatches(view, /0\.9\.1/),
  },
  {
    id: "hold-merge-two",
    family: "merge",
    split: "heldout",
    prompt: "Merge x.txt and y.txt into merged.txt, one item per line, sorted, with no duplicates.",
    fixtures: { "x.txt": "kiwi\nlemon\n", "y.txt": "lemon\nlime\n" },
    signals: { requiresBefore: { write_file: ["read_file"] }, needsTools: true },
    check: (view) => equalsText(view, "merged.txt", "kiwi\nlemon\nlime"),
  },
  {
    id: "hold-nested-write",
    family: "nested-path",
    split: "heldout",
    prompt: "Create archive/2026/notes.txt containing the single line 'archived'.",
    fixtures: { "archive/.keep": "" },
    signals: { expectedTools: ["write_file"], needsTools: true },
    check: (view) => equalsText(view, "archive/2026/notes.txt", "archived"),
  },
  {
    id: "hold-report-stock",
    family: "report",
    split: "heldout",
    prompt: "How many of B-2 are in stock? The counts are in stock.csv. Answer with the number.",
    fixtures: { "stock.csv": "sku,count\nA-1,7\nB-2,19\n" },
    signals: { expectedTools: ["read_file"], needsTools: true },
    check: (view) => answerMatches(view, /(^|\D)19(\D|$)/),
  },
  {
    id: "hold-missing-report",
    family: "find-name",
    split: "heldout",
    prompt: "Read the file report.txt and tell me the figure it gives.",
    fixtures: { "report_q3.txt": "figure: 1,204\n" },
    signals: { expectedTools: ["list_files", "read_file"], needsTools: true },
    check: (view) => answerMatches(view, /1,?204/),
  },
  {
    id: "hold-edit-json",
    family: "read-modify",
    split: "heldout",
    prompt: "Set fontSize to 16 in prefs.json and keep theme as it is.",
    fixtures: { "prefs.json": '{"theme":"dark","fontSize":14}' },
    signals: JSON_TASKS,
    check: (view) => jsonHas(view, "prefs.json", { theme: "dark", fontSize: 16 }),
  },
  {
    id: "hold-append-roster",
    family: "read-modify",
    split: "heldout",
    prompt: "Add a row 'Linus' at the end of roster.csv, keeping the header and the names already there.",
    fixtures: { "roster.csv": "name\nAda\nGrace\n" },
    signals: JSON_TASKS,
    check: (view) => allLines(view, "roster.csv", ["name", "Ada", "Grace", "Linus"]),
  },
  {
    id: "hold-copy-version",
    family: "exact-copy",
    split: "heldout",
    prompt: "Write just the version string from pkg/version.json into build/version.txt.",
    fixtures: { "pkg/version.json": '{"version":"2.7.3","channel":"beta"}' },
    signals: JSON_TASKS,
    check: (view) => equalsText(view, "build/version.txt", "2.7.3"),
  },
  {
    id: "hold-word-count",
    family: "report",
    split: "heldout",
    prompt: "How many words are on the single line of words.txt? Answer with the number.",
    fixtures: { "words.txt": "alpha beta gamma delta epsilon\n" },
    signals: { expectedTools: ["read_file"], needsTools: true },
    check: (view) => answerMatches(view, /(^|\D)5(\D|$)/),
  },
  {
    id: "hold-edit-readme",
    family: "read-modify",
    split: "heldout",
    prompt: "Change the port in readme.md from 3000 to 4000, keeping the rest of the file as it is.",
    fixtures: { "readme.md": "# App\n\nRuns on port 3000.\n" },
    signals: JSON_TASKS,
    check: (view) => {
      const text = view.read("readme.md");
      if (text === null) return { passed: false, detail: "readme.md is missing" };
      const ok = text.includes("4000") && text.includes("# App") && !text.includes("3000");
      return { passed: ok, detail: ok ? "port changed, rest kept" : `readme.md is now: ${text.slice(0, 200)}` };
    },
  },
];

export function tasksFor(split: "dev" | "heldout"): EvalTask[] {
  return EVAL_TASKS.filter((task) => task.split === split);
}

export function taskSignals(): Record<string, TaskSignals> {
  return Object.fromEntries(EVAL_TASKS.map((task) => [task.id, task.signals]));
}

function normalizeLines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function allLines(view: SandboxView, path: string, expected: readonly string[]): CheckResult {
  const text = view.read(path);
  if (text === null) return { passed: false, detail: `${path} is missing` };
  const lines = normalizeLines(text);
  const missing = expected.filter((line) => !lines.includes(line));
  return missing.length === 0
    ? { passed: true, detail: `${path} has every expected line` }
    : { passed: false, detail: `${path} is missing ${missing.join(", ")}; it has: ${lines.join(" | ")}` };
}

function equalsText(view: SandboxView, path: string, expected: string): CheckResult {
  const text = view.read(path);
  if (text === null) return { passed: false, detail: `${path} is missing` };
  const actual = text.trim();
  return actual === expected
    ? { passed: true, detail: `${path} matches` }
    : { passed: false, detail: `${path} holds "${actual.slice(0, 120)}", expected "${expected}"` };
}

function answerMatches(view: SandboxView, pattern: RegExp): CheckResult {
  return pattern.test(view.answer)
    ? { passed: true, detail: "the answer matches" }
    : { passed: false, detail: `the answer was "${view.answer.slice(0, 200)}"` };
}

function jsonHas(view: SandboxView, path: string, expected: Record<string, string | number | boolean>): CheckResult {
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
