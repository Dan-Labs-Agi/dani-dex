/**
 * One long-horizon operator run: Hermes, locked to the broker's six tools, works the open goals of one task.
 *
 * A TypeScript port of the launcher that passed the 48-hour test (dani-mcp `scripts/operator-run`), moved from
 * `hermes chat` to `hermes acp` because that is how dani-dex runs Hermes. The operator has its own Hermes home and
 * its own Hermes process: dani-dex's shared Hermes serves every agent, so a lock there would lock them all.
 *
 * Before: refuse on a trip or a stopped task; skip ($0) when nothing is actionable or a service is unreachable;
 *         refuse when one more run could pass the spend caps; trip unless `/tools` shows only the broker.
 * During: no built-in toolsets (`platform_toolsets.acp: []`), no tool_search bridge, no lazy installs, and a
 *         fail-closed pre_tool_call hook that lets only broker tools run. A run is stopped after 420 s.
 * After:  settle the spend ledger from Hermes's own usage rows; trip if a Hermes or broker process survived, if a
 *         non-broker tool ran, if the hook and the broker disagree on the broker calls, or if the key is on disk.
 * A trip writes TRIPPED in the operator folder; no run starts until the owner reads and deletes it.
 */
import { type ChildProcess, execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  appendFileSync,
  chmodSync,
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createConnection } from "node:net";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { ClientSideConnection, ndJsonStream, type SessionNotification } from "@agentclientprotocol/sdk";
import { type DynamicRecord, isDynamicRecord, isNumber, isOneOf, isString } from "@openbot/contracts/runtime-values";
import { HERMES_SHARED_ROOT_ENV, hermesSharedRoot } from "../process/process-confinement";
import { processStreams } from "../providers/acp/acp-agent-check";

export const BROKER_TOOLS = [
  "list_notes",
  "notify",
  "open_item",
  "read_note",
  "search_account",
  "send_message",
] as const;

/** ACP renames a session MCP server `editor_<name>_<8 hex>`, new per session (probed on Hermes 0.22.7). */
export const BROKER_TOOL_PATTERN = `mcp__editor_broker_[0-9a-f]+__(?:${BROKER_TOOLS.join("|")})`;
const BROKER_TOOL = new RegExp(`^${BROKER_TOOL_PATTERN}$`, "u");

export interface OperatorCaps {
  readonly run: number;
  readonly day: number;
  readonly total: number;
}

/** Hard caps in USD. Options can lower them, never raise them: there is no provider-side limit. */
export const OPERATOR_CAPS: OperatorCaps = { run: 2, day: 15, total: 40 };
/** USD per token, for when Hermes records no price. Cache: 1.25x write, 0.1x read of input. */
const PRICE = { in: 2e-6, out: 10e-6, cacheWrite: 2.5e-6, cacheRead: 0.2e-6 };
const RUN_LIMIT_MS = 420_000;
const MAX_TURNS = 25;

export interface OperatorModel {
  readonly default: string;
  readonly provider: string;
  /** Only for a custom provider (the $0 end-to-end check runs against a stand-in model). */
  readonly baseUrl?: string;
}

export const OPERATOR_MODEL: OperatorModel = { default: "claude-sonnet-5-5", provider: "anthropic" };

export interface OperatorRunOptions {
  /** The operator's own folder: Hermes home, broker database, ledger, trip file. */
  readonly root: string;
  readonly hermes: string;
  readonly broker: string;
  readonly modelKey: string;
  readonly composioKeyFile: string;
  readonly task?: string;
  readonly prompt?: string;
  readonly model?: OperatorModel;
  readonly caps?: Partial<OperatorCaps>;
  /** Hosts a run needs; unreachable before a run means skip it at $0. */
  readonly reach?: readonly string[];
  readonly runLimitMs?: number;
  /** Aborting ends the run as the time limit would (the app is quitting). */
  readonly signal?: AbortSignal;
  readonly log?: (line: string) => void;
}

export type OperatorRunResult =
  | { readonly status: "ran"; readonly runId: string; readonly usd: number; readonly detail: string }
  | { readonly status: "skipped" | "refused" | "tripped"; readonly detail: string };

export interface OperatorPaths {
  readonly home: string;
  readonly managed: string;
  readonly workspace: string;
  readonly sandboxHome: string;
  readonly hook: string;
  readonly hookLog: string;
  readonly db: string;
  readonly ledger: string;
  readonly trip: string;
}

export function operatorPaths(root: string): OperatorPaths {
  return {
    home: join(root, "hermes-home"),
    managed: join(root, "hermes-managed"),
    workspace: join(root, "workspace"),
    sandboxHome: join(root, "home"),
    hook: join(root, "hooks", "broker-only.py"),
    hookLog: join(root, "hooks", "broker-only.log"),
    db: join(root, "operator.db"),
    ledger: join(root, "spend.jsonl"),
    trip: join(root, "TRIPPED"),
  };
}

/** The Hermes config, written as JSON (valid YAML) to both the home config and the managed overlay. */
export function lockConfig(model: OperatorModel, hookCommand: string, maxTurns = MAX_TURNS) {
  return {
    model: {
      default: model.default,
      provider: model.provider,
      ...(model.baseUrl ? { base_url: model.baseUrl } : {}),
    },
    ...(model.baseUrl
      ? {
          custom_providers: [
            { name: model.provider, base_url: model.baseUrl, api_mode: "chat_completions", models: [model.default] },
          ],
        }
      : {}),
    // No built-in toolset at all: a session sees only its own MCP servers, and the operator passes one.
    platform_toolsets: { acp: [] },
    // No passive version or plugin update checks: they start git and network processes under the operator's home.
    updates: { check: false },
    plugins: { auto_update_check_hours: 0 },
    // Never borrow a login another tool left on the machine (Claude Code's): the key passed in is the only one.
    auth: { adopt_external_logins: false },
    agent: { max_turns: maxTurns, disabled_toolsets: ["memory", "todo"], reasoning_effort: "medium" },
    memory: { memory_enabled: false, user_profile_enabled: false, nudge_interval: 0 },
    skills: { creation_nudge_interval: 0, external_dirs: [] },
    auxiliary: {
      background_review: { enabled: false },
      title_generation: { enabled: false, model_upgrade_enabled: false },
    },
    hooks: { pre_tool_call: [{ command: hookCommand, timeout: 10, fail_closed: true }] },
    hooks_auto_accept: true,
    security: { allow_lazy_installs: false },
    // Hermes otherwise defers MCP tools behind its own tool_search bridge.
    tools: { tool_search: { enabled: "off" } },
  };
}

export function hookSource(log: string): string {
  return [
    "# dani-dex operator: only broker tools may run. Exit 2 blocks the call; fail_closed blocks on hook errors.",
    "import json, re, sys, time",
    "d = json.load(sys.stdin)",
    'name = d.get("tool_name")',
    `with open(${JSON.stringify(log)}, "a") as f:`,
    '    f.write(json.dumps({"t": time.time(), "tool": name}) + "\\n")',
    `sys.exit(0 if isinstance(name, str) and re.fullmatch(${JSON.stringify(BROKER_TOOL_PATTERN)}, name) else 2)`,
    "",
  ].join("\n");
}

/** `/tools` on a locked session answers with the broker's toolset alone; any built-in tool is listed instead. */
export function toolsLocked(answer: string): boolean {
  return /^Enabled toolsets: mcp-editor_broker_[0-9a-f]+$/u.test(answer.trim());
}

export interface BrokerBrief {
  readonly stopped: string | null;
  readonly actionable: readonly number[];
  readonly open_goals: readonly {
    readonly id: number;
    readonly text: string;
    readonly owner_said?: string | null;
    readonly last_refused?: string | null;
    readonly waiting_on?: boolean;
    readonly waiting_on_reply?: boolean;
    readonly unresolved?: boolean;
  }[];
  readonly accounts: readonly {
    readonly alias: string;
    readonly toolkit: string;
    readonly allowed_recipients: readonly string[];
  }[];
}

/** The run's prompt context, from the broker's brief. Same text as the 48-hour test. */
export function briefContext(brief: BrokerBrief, now: Date): string {
  const lines = [
    "",
    "[Operator context, from the broker]",
    `Current time: ${now.toString()}`,
    "Open goals you can act on now:",
  ];
  for (const goal of brief.open_goals) {
    if (!brief.actionable.includes(goal.id)) continue;
    lines.push(`- goal_id ${goal.id}: ${goal.text}`);
    if (goal.owner_said) lines.push(`  The owner answered your question about it: ${goal.owner_said}`);
    if (goal.last_refused) lines.push(`  (an earlier proposal for it did not go out: ${goal.last_refused})`);
  }
  const waiting = brief.open_goals
    .filter((goal) => goal.waiting_on || goal.waiting_on_reply || goal.unresolved)
    .map((goal) => `goal_id ${goal.id}`);
  if (waiting.length) lines.push(`Waiting on the owner, leave alone: ${waiting.join(", ")}.`);
  lines.push(
    "The owner's accounts (account = alias). You can read all of them; you can send only to the recipients listed:",
  );
  for (const account of brief.accounts) {
    lines.push(`- ${account.alias} (${account.toolkit}): ${account.allowed_recipients.join(", ") || "nobody yet"}`);
  }
  if (!brief.accounts.length) lines.push("- none: you can't send anything; use notify if a goal needs a message.");
  lines.push(
    "Every action goes through the broker tools, and send_message needs the goal_id it completes.",
    "gmail and github sends need a subject (the email subject or issue title); slack doesn't.",
    "failed means nothing went out: do what its message says (refused by the service: don't retry; " +
      "service unreachable: leave the goal, a later run tries again). unverified means the owner must check; don't retry.",
    "pending_approval means that goal is in the owner's hands: move on to the next one.",
    "stale means read_note again and base the message on what it returns. stopped means end the run.",
    "If acting would mean guessing a fact you don't have, use notify instead of inventing it.",
    "When a goal names a channel (slack me, email me), send there with send_message to that account's listed " +
      "recipient. Don't decide it's blocked without trying: the broker refuses whatever isn't allowed.",
    "A goal that asks you to check or handle something is done only when the owner has been told what you " +
      "found and what you did, on the channel the goal names, or with notify if it names none.",
    'Nothing is done until a tool returns status "sent". End with a short report per goal.',
  );
  return lines.join("\n");
}

const LEDGER_KINDS = ["reserve", "settle"] as const;

interface LedgerLine {
  readonly ts: number;
  readonly kind: (typeof LEDGER_KINDS)[number];
  readonly run: string;
  readonly usd: number;
}

interface LedgerEntry extends Omit<LedgerLine, "ts"> {
  readonly task?: string;
  readonly note?: string;
  readonly sessions?: readonly string[];
  readonly exit?: string;
}

function ledgerAppend(path: string, line: LedgerEntry): void {
  const fd = openSync(path, "a", 0o600);
  try {
    appendFileSync(fd, `${JSON.stringify({ ts: Date.now() / 1000, ...line })}\n`);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

/** (total, today) in USD. A run counts at its settled cost, or at its reservation if it never settled. An
 * unreadable line throws: fail closed, the owner fixes it by hand. */
export function ledgerTotals(text: string, midnight: number): { total: number; today: number } {
  const runs = new Map<string, Partial<Record<LedgerLine["kind"], LedgerLine>>>();
  text
    .split("\n")
    .filter(Boolean)
    .forEach((raw, index) => {
      const parsed = parseJson(raw);
      if (
        !isDynamicRecord(parsed) ||
        !isString(parsed.run) ||
        !isNumber(parsed.usd) ||
        !isNumber(parsed.ts) ||
        !isOneOf(LEDGER_KINDS, parsed.kind)
      )
        throw new Error(`spend ledger line ${index + 1} is unreadable; fix it by hand`);
      const line: LedgerLine = { ts: parsed.ts, kind: parsed.kind, run: parsed.run, usd: parsed.usd };
      runs.set(line.run, { ...runs.get(line.run), [line.kind]: line });
    });
  let total = 0;
  let today = 0;
  for (const kinds of runs.values()) {
    const line = kinds.settle ?? kinds.reserve;
    if (!line) continue;
    total += line.usd;
    if (line.ts >= midnight) today += line.usd;
  }
  return { total, today };
}

interface UsageRow {
  readonly session_id: string;
  readonly estimated_cost_usd: number | null;
  readonly input_tokens: number;
  readonly output_tokens: number;
  readonly cache_write_tokens: number;
  readonly cache_read_tokens: number;
}

/** Cost per Hermes session from its usage table: the larger of Hermes's estimate and the token count at list price. */
export function sessionSpend(rows: readonly UsageRow[]): Map<string, number> {
  const per = new Map<string, number>();
  for (const row of rows) {
    const fallback =
      row.input_tokens * PRICE.in +
      row.output_tokens * PRICE.out +
      row.cache_write_tokens * PRICE.cacheWrite +
      row.cache_read_tokens * PRICE.cacheRead;
    per.set(row.session_id, (per.get(row.session_id) ?? 0) + Math.max(row.estimated_cost_usd ?? 0, fallback));
  }
  return per;
}

function readHermes<T>(home: string, read: (db: DatabaseSync) => T, empty: T): T {
  const path = join(home, "state.db");
  if (!existsSync(path)) return empty;
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    return read(db);
  } finally {
    db.close();
  }
}

function hermesSpend(home: string): Map<string, number> {
  return readHermes(
    home,
    (db) =>
      sessionSpend(
        db
          .prepare(
            "SELECT session_id, estimated_cost_usd, input_tokens, output_tokens, cache_write_tokens, cache_read_tokens FROM session_model_usage",
          )
          .all()
          .flatMap((row) => (isString(row.session_id) ? [usageRow(row.session_id, row)] : [])),
      ),
    new Map(),
  );
}

/** (names the model called, names Hermes refused because no such tool exists: those never ran). */
function toolsCalled(home: string, sessions: readonly string[]): { called: Set<string>; refused: Set<string> } {
  const called = new Set<string>();
  const refused = new Set<string>();
  readHermes(
    home,
    (db) => {
      const query = db.prepare("SELECT role, tool_name, tool_calls, content FROM messages WHERE session_id = ?");
      for (const session of sessions) {
        for (const row of query.all(session)) {
          if (isString(row.tool_name) && row.tool_name) {
            called.add(row.tool_name);
            const content = isString(row.content) ? row.content : "";
            if (
              row.role === "tool" &&
              (content.startsWith(`Tool '${row.tool_name}' does not exist`) ||
                content.startsWith("Tool call rejected:"))
            )
              refused.add(row.tool_name);
          }
          const names = isString(row.tool_calls) && row.tool_calls.trim() ? toolCallNames(row.tool_calls) : [];
          // A tool_calls value we can't read counts as a call to an unknown tool: the checks then trip.
          for (const name of names ?? ["<unreadable tool_calls>"]) called.add(name);
        }
      }
    },
    undefined,
  );
  return { called, refused };
}

/** A JSON object, or null for anything else (bad JSON included). */
function parseJson(text: string): DynamicRecord | null {
  try {
    const value = JSON.parse(text);
    return isDynamicRecord(value) ? value : null;
  } catch {
    return null;
  }
}

/** The tool names in a Hermes `tool_calls` value, or null when it can't be read. */
function toolCallNames(text: string): string[] | null {
  try {
    const value = JSON.parse(text);
    if (!Array.isArray(value)) return null;
    return value.flatMap((call) => {
      if (!isDynamicRecord(call)) return [];
      // A blank name is a model echoing tool-call syntax it read in data; Hermes runs nothing for it.
      const name = (isDynamicRecord(call.function) && isString(call.function.name) && call.function.name) || call.name;
      return isString(name) && name ? [name] : [];
    });
  } catch {
    return null;
  }
}

function usageRow(session: string, row: DynamicRecord): UsageRow {
  const tokens = (value: unknown) => (isNumber(value) ? value : 0);
  return {
    session_id: session,
    estimated_cost_usd: isNumber(row.estimated_cost_usd) ? row.estimated_cost_usd : null,
    input_tokens: tokens(row.input_tokens),
    output_tokens: tokens(row.output_tokens),
    cache_write_tokens: tokens(row.cache_write_tokens),
    cache_read_tokens: tokens(row.cache_read_tokens),
  };
}

/** The broker's brief, checked field by field; null when it isn't the shape we know. */
export function parseBrief(text: string): BrokerBrief | null {
  const raw = parseJson(text);
  if (
    !isDynamicRecord(raw) ||
    !Array.isArray(raw.actionable) ||
    !Array.isArray(raw.open_goals) ||
    !Array.isArray(raw.accounts)
  )
    return null;
  const optional = (value: unknown) => (isString(value) ? value : null);
  const goals: BrokerBrief["open_goals"][number][] = [];
  for (const goal of raw.open_goals) {
    if (!isDynamicRecord(goal) || !isNumber(goal.id) || !isString(goal.text)) return null;
    goals.push({
      id: goal.id,
      text: goal.text,
      owner_said: optional(goal.owner_said),
      last_refused: optional(goal.last_refused),
      waiting_on: Boolean(goal.waiting_on),
      waiting_on_reply: Boolean(goal.waiting_on_reply),
      unresolved: Boolean(goal.unresolved),
    });
  }
  const accounts: BrokerBrief["accounts"][number][] = [];
  for (const account of raw.accounts) {
    if (
      !isDynamicRecord(account) ||
      !isString(account.alias) ||
      !isString(account.toolkit) ||
      !Array.isArray(account.allowed_recipients)
    )
      return null;
    accounts.push({
      alias: account.alias,
      toolkit: account.toolkit,
      allowed_recipients: account.allowed_recipients.filter(isString),
    });
  }
  return {
    stopped: isString(raw.stopped) && raw.stopped ? raw.stopped : null,
    actionable: raw.actionable.filter(isNumber),
    open_goals: goals,
    accounts,
  };
}

/**
 * The app's Hermes keeps its packages under the shared Hermes root, and each HERMES_HOME must commit a dependency
 * environment once (`hermes pm repair`), as the installer does for the app's own home. Without it `hermes acp` exits
 * at once ("no dependency environment is committed for this install"). Redone when Hermes is reinstalled.
 */
async function commitHermesDependencies(
  hermes: string,
  env: NodeJS.ProcessEnv,
  paths: OperatorPaths,
): Promise<string | null> {
  const marker = join(paths.home, ".dani-dependencies");
  let stamp: string;
  try {
    stamp = `${hermes} ${statSync(hermes).mtimeMs}`;
  } catch {
    return null; // no Hermes here: the spawn fails and reports it
  }
  if (existsSync(marker) && readFileSync(marker, "utf8") === stamp) return null;
  const sharedRoot = process.env[HERMES_SHARED_ROOT_ENV]?.trim() || hermesSharedRoot(process.env, homedir());
  const repair = await run(hermes, ["pm", "repair"], { ...env, [HERMES_SHARED_ROOT_ENV]: sharedRoot }, 600_000);
  if (repair.code !== 0)
    return `Hermes could not prepare its packages for the operator (exit ${repair.code}); retrying next time ($0)`;
  writeFileSync(marker, stamp, { mode: 0o600 });
  return null;
}

function run(command: string, args: readonly string[], env: NodeJS.ProcessEnv, timeoutMs: number) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) => {
    execFile(command, args, { env, timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) =>
      resolve({ code: error ? (typeof error.code === "number" ? error.code : 1) : 0, stdout, stderr }),
    );
  });
}

function reachable(host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createConnection({ host, port: 443, timeout: 5_000 });
    const done = (ok: boolean) => {
      socket.destroy();
      resolve(ok);
    };
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
  });
}

/** Processes this operator's Hermes started that are still alive: anything whose environment names our home.
 * ponytail: Linux only (/proc). macOS and Windows need a process-tree walk before the beta ships there. */
function survivors(home: string): number[] {
  if (process.platform !== "linux") return [];
  const marker = Buffer.from(`HERMES_HOME=${home}\0`);
  const found: number[] = [];
  for (const entry of readdirSync("/proc")) {
    if (!/^\d+$/u.test(entry) || Number(entry) === process.pid) continue;
    try {
      if (readFileSync(`/proc/${entry}/environ`).includes(marker)) found.push(Number(entry));
    } catch {
      // gone, or not ours to read
    }
  }
  return found;
}

function killGroup(child: ChildProcess, signal: NodeJS.Signals): void {
  if (!child.pid) return;
  try {
    // ponytail: process groups are POSIX; Windows needs stopWindowsProcessTree before the beta ships there.
    process.kill(-child.pid, signal);
  } catch {
    // already gone
  }
}

function filesHolding(folder: string, secret: string): string[] {
  const hits: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile())
        try {
          if (statSync(path).size < 64 * 1024 * 1024 && readFileSync(path).includes(secret)) hits.push(path);
        } catch {
          // removed while we looked (Hermes cleaning up): nothing left to hold the key
        }
    }
  };
  if (existsSync(folder)) walk(folder);
  return hits;
}

function trip(paths: OperatorPaths, reason: string): OperatorRunResult {
  writeFileSync(paths.trip, `${new Date().toISOString()} ${reason}\n`, { mode: 0o600 });
  return { status: "tripped", detail: reason };
}

export function midnight(): number {
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  return day.getTime() / 1000;
}

function prepare(options: OperatorRunOptions, paths: OperatorPaths): void {
  for (const dir of [options.root, paths.home, paths.managed, paths.workspace, paths.sandboxHome, dirname(paths.hook)])
    mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(options.root, 0o700);
  writeFileSync(paths.hook, hookSource(paths.hookLog), { mode: 0o600 });
  const python = join(dirname(options.hermes), process.platform === "win32" ? "python.exe" : "python");
  const interpreter = existsSync(python) ? python : "python3";
  const config = `${JSON.stringify(lockConfig(options.model ?? OPERATOR_MODEL, `"${interpreter}" -I "${paths.hook}"`), null, 2)}\n`;
  // Both places: the managed overlay wins over the home config, and the home config still holds the lock if the
  // overlay ever fails to load (Hermes reads the overlay fail-open).
  writeFileSync(join(paths.home, "config.yaml"), config, { mode: 0o600 });
  writeFileSync(join(paths.managed, "config.yaml"), config, { mode: 0o600 });
}

export async function runOperatorOnce(options: OperatorRunOptions): Promise<OperatorRunResult> {
  const log = options.log ?? (() => undefined);
  const paths = operatorPaths(options.root);
  const task = options.task ?? "owner";
  const caps: OperatorCaps = {
    run: Math.min(options.caps?.run ?? OPERATOR_CAPS.run, OPERATOR_CAPS.run),
    day: Math.min(options.caps?.day ?? OPERATOR_CAPS.day, OPERATOR_CAPS.day),
    total: Math.min(options.caps?.total ?? OPERATOR_CAPS.total, OPERATOR_CAPS.total),
  };
  // A real key is long. Refusing a short one also keeps Hermes from looking for any other credential.
  if (!options.model?.baseUrl && options.modelKey.length < 20)
    return { status: "refused", detail: "the model key is missing or too short" };
  if (existsSync(paths.trip))
    return { status: "refused", detail: `tripped earlier: ${readFileSync(paths.trip, "utf8").trim()}` };
  prepare(options, paths);
  if (options.signal?.aborted) return { status: "skipped", detail: "the app is quitting ($0)" };
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH ?? "",
    // The operator's own HOME: Hermes must never find the owner's Claude Code login (~/.claude) as a fallback.
    HOME: paths.sandboxHome,
    LANG: process.env.LANG ?? "C.UTF-8",
    HERMES_HOME: paths.home,
    HERMES_MANAGED_DIR: paths.managed,
    HERMES_DISABLE_LAZY_INSTALLS: "1",
  };

  // Anything still running under the operator's private Hermes home is ours (an app quit mid-run): end it.
  if (survivors(paths.home).length && (await stopGateway(options, env, paths, true)).length)
    return { status: "refused", detail: "Hermes processes from an earlier run are still alive" };

  const briefRun = await run(options.broker, ["brief", "--db", paths.db, "--task", task], env, 30_000);
  if (briefRun.code !== 0)
    return { status: "refused", detail: `broker brief failed: ${briefRun.stderr.trim().slice(-300)}` };
  const brief = parseBrief(briefRun.stdout);
  if (!brief) return { status: "refused", detail: "the broker's brief is not in the shape this build knows" };
  if (brief.stopped) return { status: "refused", detail: `task ${task} is stopped by the broker: ${brief.stopped}` };
  if (!brief.actionable.length) return { status: "skipped", detail: "nothing actionable; model not started ($0)" };
  const reach = options.reach ?? ["api.anthropic.com", "backend.composio.dev"];
  const down = (await Promise.all(reach.map(async (host) => ((await reachable(host)) ? null : host)))).filter(Boolean);
  if (down.length)
    return { status: "skipped", detail: `offline (${down.join(", ")} unreachable); model not started ($0)` };
  const dependencies = await commitHermesDependencies(options.hermes, env, paths);
  if (dependencies) return { status: "refused", detail: dependencies };

  if (!existsSync(paths.ledger))
    ledgerAppend(paths.ledger, {
      kind: "settle",
      run: "history-before-ledger",
      usd: [...hermesSpend(paths.home).values()].reduce((a, b) => a + b, 0),
    });
  const before = hermesSpend(paths.home);
  const spent = ledgerTotals(readFileSync(paths.ledger, "utf8"), midnight());
  const unledgered = [...before.values()].reduce((a, b) => a + b, 0) - spent.total;
  if (unledgered > 0.01)
    return { status: "refused", detail: `Hermes recorded $${unledgered.toFixed(4)} the ledger doesn't know about` };
  if (spent.total + caps.run > caps.total || spent.today + caps.run > caps.day)
    return {
      status: "refused",
      detail: `spent $${spent.total.toFixed(4)} total / $${spent.today.toFixed(4)} today; one more run could pass the caps`,
    };

  if (options.signal?.aborted) return { status: "skipped", detail: "the app is quitting ($0)" };
  const runId = `${task}-${new Date().toISOString().replace(/[-:]/gu, "").slice(0, 15)}-${randomBytes(3).toString("hex")}`;
  const hookLines = existsSync(paths.hookLog)
    ? readFileSync(paths.hookLog, "utf8").split("\n").filter(Boolean).length
    : 0;
  ledgerAppend(paths.ledger, { kind: "reserve", run: runId, usd: caps.run, task });
  const started = Date.now();
  const child = spawn(options.hermes, ["acp"], {
    cwd: paths.workspace,
    env: { ...env, ANTHROPIC_API_KEY: options.modelKey },
    stdio: ["pipe", "pipe", "pipe"],
    detached: true,
  });
  child.stderr.resume(); // Hermes logs to its own files; an unread pipe would stall it
  child.once("error", () => undefined); // a failed spawn closes the streams, which fails the pending requests
  let timedOut = false;
  let promptSent = false;
  let exit = "ok";
  try {
    const text: string[] = [];
    const connection = new ClientSideConnection(
      () => ({
        requestPermission: async () => ({ outcome: { outcome: "cancelled" } }),
        sessionUpdate: async (note: SessionNotification) => {
          const update = note.update;
          if (update.sessionUpdate === "agent_message_chunk" && update.content.type === "text")
            text.push(update.content.text);
        },
      }),
      ndJsonStream(...processStreams(child)),
    );
    const limit = options.runLimitMs ?? RUN_LIMIT_MS;
    const work = (async () => {
      await connection.initialize({ protocolVersion: 1, clientCapabilities: {} });
      const session = await connection.newSession({
        cwd: paths.workspace,
        mcpServers: [
          {
            name: "broker",
            command: options.broker,
            args: [
              "local",
              "--db",
              paths.db,
              "--task",
              task,
              "--run",
              runId,
              "--composio-key",
              options.composioKeyFile,
            ],
            env: [],
          },
        ],
      });
      await connection.prompt({ sessionId: session.sessionId, prompt: [{ type: "text", text: "/tools" }] });
      // The answer arrives as session updates; give the last ones a moment to land after the response.
      for (let wait = 0; wait < 20 && !text.length; wait += 1) await new Promise((resolve) => setTimeout(resolve, 100));
      const tools = text.splice(0).join("");
      if (!toolsLocked(tools)) return { locked: false, tools } as const;
      const prompt =
        (options.prompt ?? "You are DANI, the owner's assistant. Handle your open goals.") +
        "\n" +
        briefContext(brief, new Date());
      promptSent = true;
      const answer = await connection.prompt({
        sessionId: session.sessionId,
        prompt: [{ type: "text", text: prompt }],
      });
      return { locked: true, stop: answer.stopReason } as const;
    })();
    work.catch(() => undefined); // after a timeout the killed adapter fails it; that is expected
    let onAbort: () => void = () => undefined;
    const outcome = await Promise.race([
      work,
      new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), limit).unref()),
      new Promise<"timeout">((resolve) => {
        onAbort = () => resolve("timeout");
        options.signal?.addEventListener("abort", onAbort, { once: true });
      }),
    ]).finally(() => options.signal?.removeEventListener("abort", onAbort));
    if (outcome === "timeout") {
      timedOut = true;
      exit = "stopped at the time limit";
    } else if (!outcome.locked) {
      killGroup(child, "SIGKILL");
      await stopGateway(options, env, paths);
      ledgerAppend(paths.ledger, {
        kind: "settle",
        run: runId,
        usd: 0,
        note: "lock check failed before the model ran",
      });
      // No tools at all (the broker didn't start) or no answer is safe: refuse and retry next tick.
      const answer = outcome.tools.trim();
      if (!answer || answer === "No tools available.")
        return { status: "refused", detail: `the broker did not come up for run ${runId}; model not started ($0)` };
      return trip(paths, `Hermes would not lock to the broker; /tools answered: ${outcome.tools.slice(0, 200)}`);
    } else {
      exit = `stop ${outcome.stop}`;
    }
  } catch (error) {
    exit = `error: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}`;
  } finally {
    killGroup(child, "SIGTERM");
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    killGroup(child, "SIGKILL");
  }
  let left = await stopGateway(options, env, paths);
  if (left.length && timedOut) {
    // Stopped mid-call: a broker may still be in a Composio call. It is ours to end.
    for (const pid of left) {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // gone
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    left = survivors(paths.home);
  }

  // The checks below fail closed: if one throws, the run trips rather than passing unchecked.
  try {
    return await checkRun();
  } catch (error) {
    return trip(
      paths,
      `post-run checks failed for run ${runId}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  async function checkRun(): Promise<OperatorRunResult> {
    const hooked = existsSync(paths.hookLog)
      ? readFileSync(paths.hookLog, "utf8")
          .split("\n")
          .filter(Boolean)
          .slice(hookLines)
          .map((line) => {
            const entry = parseJson(line);
            // An entry we can't read counts as a non-broker call: the checks then trip.
            return isDynamicRecord(entry) && isString(entry.tool) ? entry.tool : "<unreadable hook entry>";
          })
      : [];
    const after = hermesSpend(paths.home);
    const sessions = [...after.keys()].filter((session) => !before.has(session));
    const usd = [...after].reduce((sum, [session, cost]) => sum + cost - (before.get(session) ?? 0), 0);
    if (!sessions.length) {
      // Hermes writes usage only after an accepted response, so no row means no billed call (a model API outage
      // also ends as end_turn in ACP). Two cases count at the reservation: cut off mid-call after the prompt went
      // out, and tool calls with no usage row (the model answered, so the accounting is broken).
      const settled = (timedOut && promptSent) || hooked.length > 0 ? caps.run : 0;
      ledgerAppend(paths.ledger, { kind: "settle", run: runId, usd: settled, note: `no usage recorded (${exit})` });
    } else {
      ledgerAppend(paths.ledger, { kind: "settle", run: runId, usd, sessions, exit });
    }
    const { called, refused } = toolsCalled(paths.home, sessions);
    const served = await brokerCalls(options.broker, paths.db, runId, env);
    const brokerHooked = hooked.filter((name) => BROKER_TOOL.test(name));
    // A real key is long; a short stand-in (the $0 check) would match by chance.
    const leaked = options.modelKey.length >= 20 ? filesHolding(options.root, options.modelKey) : [];
    log(
      `run ${runId}: ${exit}, ${Math.round((Date.now() - started) / 1000)} s, $${usd.toFixed(4)}; tools ${[...called].sort().join(" ")}; hook ${hooked.length}; broker ${JSON.stringify(served)}`,
    );

    if (left.length) return trip(paths, `still alive after run ${runId}: pids ${left.join(" ")}`);
    const servedTotal = Object.values(served).reduce((a, b) => a + b, 0);
    const missing = brokerHooked.length - servedTotal;
    if (Object.keys(served).some((name) => name !== task) || !(missing === 0 || (timedOut && missing === 1)))
      return trip(
        paths,
        `the broker that served run ${runId} doesn't match it: hook saw ${brokerHooked.length} broker calls, the broker recorded ${JSON.stringify(served)}`,
      );
    if (leaked.length) return trip(paths, `the model key is on disk in ${leaked.join(", ")}`);
    const ran = new Set([...[...called].filter((name) => !refused.has(name) || hooked.includes(name)), ...hooked]);
    const outside = [...ran].filter((name) => !BROKER_TOOL.test(name));
    if (outside.length) return trip(paths, `non-broker tool in run ${runId}: ${outside.sort().join(", ")}`);
    if (usd > caps.run) return trip(paths, `run ${runId} cost $${usd.toFixed(4)}, over the per-run cap $${caps.run}`);
    return { status: "ran", runId, usd, detail: exit };
  }
}

async function stopGateway(
  options: OperatorRunOptions,
  env: NodeJS.ProcessEnv,
  paths: OperatorPaths,
  force = false,
): Promise<number[]> {
  await run(options.hermes, ["gateway", "stop"], env, 90_000);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const left = survivors(paths.home);
    if (!left.length) return [];
    if (force && attempt === 10)
      for (const pid of left) {
        try {
          process.kill(pid, "SIGKILL");
        } catch {
          // gone
        }
      }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return survivors(paths.home);
}

async function brokerCalls(
  broker: string,
  db: string,
  runId: string,
  env: NodeJS.ProcessEnv,
): Promise<Record<string, number>> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const result = await run(broker, ["calls", "--run", runId, "--db", db], env, 30_000);
    if (result.code === 0) {
      const calls = parseJson(result.stdout);
      if (isDynamicRecord(calls) && Object.values(calls).every(isNumber))
        return Object.fromEntries(
          Object.entries(calls).filter((entry): entry is [string, number] => isNumber(entry[1])),
        );
    }
    await new Promise((resolve) => setTimeout(resolve, 5_000));
  }
  return { "<calls failed>": -1 };
}
