import { lstatSync, realpathSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import type { AgentMode } from "@dani-dex/contracts/ipc";
import { type DynamicRecord, isDynamicRecord, isString } from "@dani-dex/contracts/runtime-values";
import { isPathInside } from "../../lib/path-containment";

export type ToolDecision = "allow" | "ask" | "deny";

export interface ToolCall {
  threadId: string;
  name: string;
  input: unknown;
  asksForEdits?: boolean;
}

export interface ToolVerdict {
  decision: ToolDecision;
  message: string;
}

export type ToolGate = (call: ToolCall) => ToolVerdict;

export const TOOL_GATE_CONFIG_FILE = "tool-gate.curl";
export const GATE_RULE_SUFFIX = "(plugin approval rule)";
const ENGINE_WRITE = "<write to ";
const CALL_TEXT_LIMIT = 4000;

export function toolGateCurlConfig(route: { url: string; bearer: string }): string {
  return [
    `url = "${route.url}"`,
    `header = "Authorization: Bearer ${route.bearer}"`,
    'header = "Content-Type: application/json"',
    'noproxy = "*"',
    "",
  ].join("\n");
}

export function hermesGateAnswer(gate: ToolGate, payload: unknown): DynamicRecord {
  if (!isDynamicRecord(payload) || !isString(payload.tool_name) || !isString(payload.session_id))
    return { action: "block", message: "The tool call has no name or session." };
  const verdict = gate({
    threadId: payload.session_id || scriptSession(payload.extra),
    name: payload.tool_name,
    input: payload.tool_input,
    asksForEdits: true,
  });
  if (verdict.decision === "allow") return {};
  return { action: verdict.decision === "ask" ? "approve" : "block", message: verdict.message };
}

function scriptSession(extra: unknown): string {
  return isDynamicRecord(extra) && isString(extra.task_id) ? extra.task_id : "";
}

function describeCall(name: string, input: unknown): string {
  const args = isDynamicRecord(input) ? input : {};
  const wrapped = wrappedCalls(name.toLowerCase(), args);
  if (wrapped)
    return wrapped
      .map((call) => describeCall(call.name, call.input))
      .join("\n\n")
      .slice(0, CALL_TEXT_LIMIT);
  if (COMMAND_TOOLS.has(name.toLowerCase()) && isString(args.command)) return args.command.slice(0, CALL_TEXT_LIMIT);
  const calls = Array.isArray(args.tools) ? args.tools.filter(isDynamicRecord) : [];
  const parts = calls.some((call) => isString(call.tool_slug))
    ? calls.map((call) => `${String(call.tool_slug)}\n${JSON.stringify(call.arguments ?? {}, null, 2)}`)
    : [`${name.split("__").at(-1) ?? name}\n${JSON.stringify(args, null, 2)}`];
  return parts.join("\n\n").slice(0, CALL_TEXT_LIMIT);
}

export interface ToolGateAgent {
  mode: AgentMode;
  workspacePath: string;
  roots: readonly string[];
  asksFirst?: boolean;
}

const PLAN_MODE_MESSAGE =
  "Plan mode is on, so this call did not run. You can read and search. You cannot change files, run commands that change things, or act in connected apps. Give the user your plan as the answer, then stop. To let you do it, the user changes the mode next to the message box.";

export const SIGN_IN_MESSAGE =
  "This call did not run. Do not make or write sign-in links. Call dani.connect_apps with all the apps that you need: it shows the user one card with Connect buttons, and dani-dex sends you a message when they are connected.";

export const UNNAMED_CALL_MESSAGE =
  "This call did not run, because it does not name a tool. Send it again with the exact name of the tool and its arguments.";
const UNNAMED_CALL = "mcp_unknown";

export const BROKEN_CALL_MESSAGE =
  'This call did not run, because the value of calls is not valid JSON. Send calls as an array, not as text, in this form: {"calls":[{"name":"the exact tool name","arguments":{}}]}';

const READ_TOOLS = new Set([
  "agent",
  "askuserquestion",
  "bashoutput",
  "clarify",
  "delegate_task",
  "enterplanmode",
  "exitplanmode",
  "glob",
  "grep",
  "listmcpresourcestool",
  "ls",
  "lsp",
  "notebookread",
  "read",
  "read_file",
  "read_terminal",
  "readmcpresourcetool",
  "search_files",
  "session_search",
  "skill",
  "skill_view",
  "skills_list",
  "task",
  "taskcreate",
  "taskget",
  "tasklist",
  "taskoutput",
  "taskupdate",
  "todo",
  "todo_list",
  "todowrite",
  "tool_describe",
  "tool_search",
  "toolsearch",
  "video_analyze",
  "vision_analyze",
  "web_extract",
  "web_search",
  "webfetch",
  "websearch",
  "x_search",
]);
const FILE_TOOLS = new Set(["edit", "multiedit", "notebookedit", "patch", "write", "write_file"]);
const COMMAND_TOOLS = new Set(["bash", "terminal"]);
const COMPOSIO_READS = new Set(["composio_search_tools", "composio_get_tool_schemas", "composio_wait_for_connections"]);
const COMPOSIO_CONNECTIONS = "composio_manage_connections";
const ENGINE_CONNECTIONS = "manage_connections";
const CONNECTION_CARE = new Set(["list", "remove", "delete", "disconnect", "rename", "set_default"]);
const COMPOSIO_EXECUTE = "composio_multi_execute_tool";

const READ_WORDS = new Set(["count", "describe", "fetch", "find", "get", "list", "query", "read", "search", "view"]);
const CHANGE_WORDS = new Set(
  "accept add approve archive assign block book buy cancel clear close comment commit connect convert copy create delete disable dismiss draft edit enable execute fork forward import insert install invite join leave label lock mark merge modify move mute open or patch pay pin post publish push put react remove rename replace reply request reset resolve respond restore revoke run save schedule send set share star start stop submit subscribe sync transfer trash trigger unarchive unlock update upload upsert write".split(
    " ",
  ),
);

const PROGRAM_INPUT = /^(?:sql\w*|\w*_sql|code|command|script|statements?|mutation)$/iu;

const PLAIN_READ_COMMAND =
  /^\s*(?:ls|pwd|cat|head|tail|wc|grep|git\s+(?:status|log|diff|show))(?:\s[^;&|<>`$\n\r\\]*)?$/u;
const RISKY_COMMAND =
  /(?:^|[\s;&|(`'"])(?:sudo|doas|su|rm|rmdir|shred|dd|mkfs\S*|fdisk|kill|killall|pkill|shutdown|reboot|chown|crontab|systemctl|launchctl|ssh|scp|rsync|sendmail|mail)(?:\.exe)?\s|\bgit(?:\.exe)?\s+(?:push|reset\s+--hard|clean)|\b(?:npm|bun|pnpm|yarn|cargo|twine|gh)\s+(?:publish|release|pr|issue|repo|api)\b|\bchmod\s+(?:-R|\+s|777)|\b(?:curl|wget)\b.*(?:\||\s-(?:d|F|T|X)|--data|--form|--upload|--request)|\bfind\b.*-(?:delete|exec)|[|]\s*(?:ba|z|da)?sh\b|>\s*(?:\/|~)/u;

/** A risky program named by its path, such as `/bin/rm`. A path that is only an argument, such as `cd src/mail`, is not one. */
const RISKY_PROGRAM_PATH =
  /(?:(?:^|[\n;&|(`'"])\s*[^\s;&|(`'"]*[\\/]|\s\/(?:usr\/(?:local\/)?)?s?bin\/)(?:sudo|doas|su|rm|rmdir|shred|dd|mkfs\S*|fdisk|kill|killall|pkill|shutdown|reboot|chown|crontab|systemctl|launchctl|ssh|scp|rsync|sendmail|mail|taskkill|schtasks|diskpart|takeown|icacls|vssadmin)(?:\.exe)?\s/iu;

/** `del`, `rd` and `iex` are also ordinary words, so they count only where a command starts. */
const RISKY_WINDOWS_COMMAND =
  /(?:^|[\s;&|({`'"])(?:remove-item|clear-content|clear-disk|format-volume|stop-process|stop-computer|restart-computer|taskkill|schtasks|diskpart|takeown|icacls|vssadmin)(?:\.exe)?\s|(?:^|[\n;&|({)=]|\s\/c\s*["']?|\s-c(?:ommand)?\s*["']?|\b(?:do|else)\s|\bexist\s+\S+\s)\s*(?:(?:del|erase|rd|ri|rm|rmdir)(?=[\s/])|iex\b(?!\s+-S))|\binvoke-expression\b|\bformat\s+[a-z]:|\breg(?:\.exe)?\s+(?:add|delete|import)\b|\b(?:iwr|irm|invoke-webrequest|invoke-restmethod)\b.*\s-(?:method|body|infile)\b/iu;

const PURE_MODULES = new Set(
  "base64 bisect collections csv dataclasses datetime decimal enum fractions functools hashlib heapq itertools json math operator random re statistics string textwrap time typing unicodedata uuid zoneinfo".split(
    " ",
  ),
);
const REACHING_CODE =
  /__|\b(?:open|eval|exec|compile|getattr|setattr|globals|locals|vars|input|breakpoint|terminal)\b|\bimport\s*\(/u;
const IMPORT_LINE =
  /^(?:from\s+([\w.]+)\s+import\s+[^;]+|import\s+([\w.]+(?:\s+as\s+\w+)?(?:\s*,\s*[\w.]+(?:\s+as\s+\w+)?)*))$/u;
const INLINE_CODE =
  /\b(?:python[\d.]*|node|bun|deno|ruby|perl|php|osascript|powershell|pwsh)\b.*(?:\s-{1,2}(?:c|e|p|eval|print|command)\b|<<)/isu;

const APP_TOOL = /^mcp__(?:(?:dani|openbot)(?:_browser)?|editor_(?:dani|openbot)(?:_browser)?_[0-9a-f]{8})__(\w+)$/u;
const PERSON_TOOL =
  /^(?:ask_user|ask_ui|request_\w+|connect_apps|acknowledge_request|react_to_user_message|show_setting|suggest_marketplace_app)$/u;

const GUARDED_PATH = /(?:^|[\\/])(?:\.git|\.claude|\.hermes|\.ssh)(?:[\\/]|$)|(?:^|[\\/])\.env(?:\.|$)/u;

const ASK_FIRST =
  /\b(?:ask|check with|confirm with|show) me\b(?!\s+(?:what|which|who|where|when|how|(?:\S+\s+){0,3}questions?)\b)[^.!?\n]{0,60}\b(?:first|before)\b|\b(?:before|first)\b[^.!?\n]{0,60}\b(?:ask|check with|confirm with|show) me\b|\b(?:wait for|get|need) my (?:ok|okay|approval|permission|confirmation|go.?ahead)\b|\bask (?:me )?for (?:my |the |a )?(?:confirmation|approval|permission)\b|\b(?:don'?t|do not|never)\b[^.!?\n]{0,60}\b(?:without|until)\b[^.!?\n]{0,30}\b(?:asking|my|i)\b/iu;

export function asksFirst(text: string): boolean {
  return ASK_FIRST.test(text);
}

export function gatedTool(agent: ToolGateAgent, call: ToolCall): ToolVerdict {
  if (opensSignIn(call.name.toLowerCase(), call.input)) return { decision: "deny", message: SIGN_IN_MESSAGE };
  if (callsAreBroken(call.name.toLowerCase(), call.input)) return { decision: "deny", message: BROKEN_CALL_MESSAGE };
  if (namesNoTool(call.name.toLowerCase(), call.input)) return { decision: "deny", message: UNNAMED_CALL_MESSAGE };
  const decision =
    call.asksForEdits && !agent.asksFirst && agent.mode !== "plan" && isFileTool(call.name)
      ? "allow"
      : decideTool(agent, call.name, call.input);
  if (decision === "allow") return { decision, message: "" };
  return { decision, message: decision === "deny" ? PLAN_MODE_MESSAGE : describeCall(call.name, call.input) };
}

function isFileTool(name: string): boolean {
  return FILE_TOOLS.has(name.toLowerCase());
}

export function decideTool(agent: ToolGateAgent, name: string, input: unknown): ToolDecision {
  if (agent.mode === "bypass" && !agent.asksFirst) return "allow";
  const args = isDynamicRecord(input) ? input : {};
  const tool = name.toLowerCase();
  const wrapped = wrappedCalls(tool, args);
  if (wrapped) {
    const decisions = wrapped.map((call) => decideTool(agent, call.name, call.input));
    return (
      decisions.find((decision) => decision === "deny") ??
      (decisions.includes("allow") && !decisions.includes("ask") ? "allow" : "ask")
    );
  }
  if (readsOnly(tool, args)) return "allow";
  if (agent.mode === "plan") return "deny";
  if (agent.asksFirst) return "ask";
  if (APP_TOOL.test(tool)) return "allow";
  if (agent.mode === "ask") return "ask";
  const otherTool: ToolDecision = tool.startsWith("mcp_") && !tool.includes("cua") ? "ask" : "allow";
  if (agent.mode === "yolo") return otherTool;
  if (FILE_TOOLS.has(tool)) {
    const path = args.file_path ?? args.notebook_path ?? args.path;
    return isString(path) && writesInside(agent, [path]) ? "allow" : "ask";
  }
  if (COMMAND_TOOLS.has(tool)) return isString(args.command) && !riskyCommand(args.command) ? "allow" : "ask";
  if (tool === "execute_code") return isString(args.code) && pureCode(args.code) ? "allow" : "ask";
  return otherTool;
}

export function engineQuestions(name: string, input: unknown): string[] {
  const args = isDynamicRecord(input) ? input : {};
  const tool = name.toLowerCase();
  const wrapped = wrappedCalls(tool, args);
  if (wrapped) return wrapped.flatMap((call) => engineQuestions(call.name, call.input));
  if (COMMAND_TOOLS.has(tool)) return isString(args.command) ? [args.command] : [];
  if (FILE_TOOLS.has(tool))
    return isString(args.path) ? [args.path, basename(args.path)].map((path) => `${ENGINE_WRITE}${path}>`) : [];
  return tool === "execute_code" && isString(args.code) ? [`execute_code <<'PY'\n${args.code}\nPY`] : [];
}

export function engineCommand(input: unknown, offersSession: boolean): string | null {
  const command = isDynamicRecord(input) && isString(input.command) ? input.command : null;
  return offersSession || command?.startsWith(ENGINE_WRITE) ? command : null;
}

export function writesInside(agent: ToolGateAgent, paths: readonly string[]): boolean {
  const roots = agent.roots.map((root) => realTarget(root) ?? root);
  return (
    paths.length > 0 &&
    paths.every((path) => {
      const target = realTarget(resolve(agent.workspacePath, path));
      return (
        target !== null &&
        roots.some((root) => isPathInside(root, target) && !GUARDED_PATH.test(target.slice(root.length)))
      );
    })
  );
}

function pureCode(code: string): boolean {
  if (REACHING_CODE.test(code)) return false;
  return code
    .split(/[\n\r;]/u)
    .filter((line) => /\bimport\b/u.test(line))
    .every((line) => {
      const match = IMPORT_LINE.exec(line.trim());
      const names = match?.[1] ? [match[1]] : (match?.[2]?.split(",") ?? []);
      return names.length > 0 && names.every((name) => PURE_MODULES.has(name.trim().split(/[.\s]/u)[0] ?? ""));
    });
}

function riskyCommand(command: string): boolean {
  return (
    [RISKY_COMMAND, RISKY_PROGRAM_PATH, RISKY_WINDOWS_COMMAND].some((risky) => risky.test(`${command} `)) ||
    INLINE_CODE.test(command)
  );
}

function jsonRecords(value: unknown): DynamicRecord[] {
  if (Array.isArray(value)) return value.map((entry) => (isDynamicRecord(entry) ? entry : {}));
  if (isDynamicRecord(value)) return [value];
  try {
    return isString(value) && value.trim() ? jsonRecords(JSON.parse(value)) : [{}];
  } catch {
    return [{}];
  }
}

function wrappedCalls(tool: string, args: DynamicRecord): { name: string; input: unknown }[] | null {
  if (tool !== "tool_call") return null;
  return jsonRecords(args.calls ?? args).map((entry) => {
    const name = entry.name ?? entry.tool_name;
    const known = isString(name) && name.trim().toLowerCase() !== "tool_call";
    return { name: known ? name.trim() : UNNAMED_CALL, input: jsonRecords(entry.arguments ?? entry.args)[0] };
  });
}

function readsOnly(tool: string, args: DynamicRecord): boolean {
  if (READ_TOOLS.has(tool)) return true;
  if (COMMAND_TOOLS.has(tool))
    return isString(args.command) && PLAIN_READ_COMMAND.test(args.command) && !args.command.includes("--output");
  if (!tool.startsWith("mcp_")) return false;
  const action = tool.split("__").at(-1) ?? tool;
  if (PERSON_TOOL.test(APP_TOOL.exec(tool)?.[1] ?? "")) return true;
  const composio = action.indexOf("composio_");
  if (composio < 0) return namesRead(action, 0);
  const meta = action.slice(composio);
  if (COMPOSIO_READS.has(meta)) return true;
  if (meta === COMPOSIO_CONNECTIONS) return connectionActions(args).every((entry) => entry === "list");
  if (meta !== COMPOSIO_EXECUTE || !Array.isArray(args.tools) || args.tools.length === 0) return false;
  return args.tools.every(
    (call) => isDynamicRecord(call) && isString(call.tool_slug) && appActionReads(call.tool_slug, call.arguments),
  );
}

function connectionActions(args: DynamicRecord): string[] {
  const toolkits = Array.isArray(args.toolkits) ? args.toolkits : [];
  if (toolkits.length === 0) return ["add"];
  return toolkits.map((entry) =>
    isDynamicRecord(entry) && isString(entry.action) ? entry.action.toLowerCase() : "add",
  );
}

function opensSignIn(tool: string, input: unknown): boolean {
  const args = isDynamicRecord(input) ? input : {};
  const wrapped = wrappedCalls(tool, args);
  if (wrapped) return wrapped.some((call) => opensSignIn(call.name.toLowerCase(), call.input));
  return (
    tool === ENGINE_CONNECTIONS ||
    (tool.startsWith("mcp_") &&
      tool.endsWith(COMPOSIO_CONNECTIONS) &&
      connectionActions(args).some((action) => !CONNECTION_CARE.has(action)))
  );
}

function callsAreBroken(tool: string, input: unknown): boolean {
  if (tool !== "tool_call" || !isDynamicRecord(input) || !isString(input.calls)) return false;
  try {
    JSON.parse(input.calls);
    return false;
  } catch {
    return true;
  }
}

function namesNoTool(tool: string, input: unknown): boolean {
  const wrapped = wrappedCalls(tool, isDynamicRecord(input) ? input : {});
  return wrapped?.some((call) => call.name === UNNAMED_CALL) ?? false;
}

function namesRead(name: string, skip: number): boolean {
  const words = name.split(/[_-]/u).slice(skip);
  return words.some((word) => READ_WORDS.has(word)) && !words.some((word) => CHANGE_WORDS.has(word));
}

export function appActionReads(tool: string, input: unknown): boolean {
  const names = isDynamicRecord(input) ? Object.keys(input) : [];
  return namesRead(tool.toLowerCase(), 1) && !names.some((name) => PROGRAM_INPUT.test(name));
}

function realTarget(path: string): string | null {
  const tail: string[] = [];
  for (let head = path; ; head = dirname(head)) {
    try {
      return join(realpathSync(head), ...tail);
    } catch {
      if (isLink(head) || dirname(head) === head) return null;
      tail.unshift(basename(head));
    }
  }
}

function isLink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}
