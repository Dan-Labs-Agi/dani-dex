import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import {
  AUTOPILOT_CANCEL_ACTION,
  AUTOPILOT_SEND_ACTION,
  type AutopilotCommand,
  parseAutopilotCommand,
} from "@dani-dex/contracts/agent-autopilot-command";
import type { AgentMode } from "@dani-dex/contracts/ipc";
import { isDynamicRecord, isString } from "@dani-dex/contracts/runtime-values";
import type { ConversationUiBlock, UiBlockState } from "@dani-dex/contracts/ui-blocks";
import { sourceText } from "@dani-dex/i18n/source";
import { createDaniDexLogger } from "@dani-dex/logging";
import type { CauseCode } from "@dani-dex/telemetry";
import { Effect } from "effect";
import { isMissingFileError } from "../backend/files/file-errors";
import {
  OPERATOR_TASK,
  type OperatorBoard,
  type OperatorSendOutcome,
  readNextWake,
  readOperatorBoard,
  readSendOutcome,
  readWorkMark,
} from "../backend/operator/operator-board";
import {
  type OperatorAnswer,
  type OperatorChat,
  type OperatorChatOrigin,
  type OperatorNotice,
  type OperatorPost,
  type OperatorPrompt,
  type OperatorReply,
  type OperatorSpendLine,
  operatorApprovalBlock,
  operatorEventText,
  operatorGoalsText,
  operatorListens,
  scrubPaths,
  takeOperatorAnswer,
} from "../backend/operator/operator-chat";
import {
  ledgerTotals,
  midnight,
  OPERATOR_CAPS,
  type OperatorRunResult,
  operatorPaths,
  RUN_LIMIT_REACHED,
  runOperatorOnce,
} from "../backend/operator/operator-run";
import { OperatorApps, type OperatorAppsOptions, operatorMode } from "./operator-apps";
import { PreferenceStore } from "./preference-file";

const logger = createDaniDexLogger("operator");

const DEFAULT_INTERVAL_MINUTES = 5;
const MINIMUM_INTERVAL_MINUTES = 3;
const RETRY_DELAY_MS = 30_000;
const NEW_WORK_DELAY_MS = 1_000;
const REPORT_DURING_RUN_MS = 3_000;
const REPORT_AFTER_ANSWER_MS = 500;
const STARTUP_REPORT_DELAY_MS = 15_000;
const BROKER_TIMEOUT_MS = 30_000;
const SEND_TIMEOUT_MS = 120_000;
const STOP_BUDGET_MS = 8_000;
const HERMES_RECHECK_MS = 60_000;
const OFFLINE_QUICK_RETRIES = 10;
const FAILURES_BEFORE_NOTE = 2;
const MAX_STUCK_STEPS = 5;
const KEEP_FINISHED_MS = 7 * 24 * 60 * 60_000;

const CAUSE_TEXT = {
  authentication: "status.agent.operatorCauseKey",
  permission: "status.agent.operatorCauseKey",
  billing: "status.agent.operatorCauseCredit",
  usage_limit: "status.agent.operatorCauseCredit",
  rate_limit: "status.agent.operatorCauseBusy",
  provider_unavailable: "status.agent.operatorCauseBusy",
  network: "status.agent.operatorCauseNetwork",
  timeout: "status.agent.operatorCauseNetwork",
} as const satisfies Partial<Record<CauseCode, string>>;

const hasCauseText = (cause: CauseCode): cause is keyof typeof CAUSE_TEXT => cause in CAUSE_TEXT;

export interface OperatorServiceOptions {
  readonly userData: string;
  readonly resourcesPath: string | null;
  readonly hermes: () => Promise<string | null>;
  readonly appModelKey: () => string | null;
  readonly apps: {
    readonly signedIn: () => boolean;
    readonly call: OperatorAppsOptions["call"];
    readonly appName: (tool: string) => string;
  };
  readonly mode: (agentId: string) => AgentMode;
  readonly post: (
    origin: OperatorChatOrigin,
    text: string,
    card?: ConversationUiBlock | null,
    connect?: readonly string[],
  ) => OperatorPost | null;
  readonly settleCard: (origin: OperatorChatOrigin, messageId: string, state: UiBlockState) => void;
  readonly notify: (notice: OperatorNotice) => void;
  readonly keepAwake: (on: boolean) => void;
  readonly env?: NodeJS.ProcessEnv;
}

export interface OperatorService {
  readonly chat: OperatorChat;
  readonly stop: () => Promise<void>;
}

interface ChatState {
  origins: Record<string, OperatorChatOrigin>;
  reported: string[];
  pending: OperatorPrompt[];
  finishedAt: Record<string, number>;
  introduced: string[];
}

const EMPTY_BOARD: OperatorBoard = { stopped: null, goals: [], events: [] };

function brokerText(text: string): string {
  return text.startsWith("-") ? ` ${text}` : text;
}

const chatKey = (origin: OperatorChatOrigin) => `${origin.agentId}/${origin.taskId ?? ""}`;

const sameChat = (left: OperatorChatOrigin, right: OperatorChatOrigin) =>
  left.agentId === right.agentId && left.taskId === right.taskId;

const isReported = (reported: ReadonlySet<string>, key: string) =>
  reported.has(key) || reported.has(key.slice(key.indexOf("/") + 1));

const goalOfKey = (key: string) => key.slice(0, Math.max(0, key.indexOf("/")));

function decodeChatState(parsed: unknown): ChatState | null {
  if (!isDynamicRecord(parsed) || parsed.version !== 1 || !isDynamicRecord(parsed.origins)) return null;
  const origins: Record<string, OperatorChatOrigin> = {};
  for (const [goalId, origin] of Object.entries(parsed.origins)) {
    if (isDynamicRecord(origin) && isString(origin.agentId) && (origin.taskId === null || isString(origin.taskId)))
      origins[goalId] = { agentId: origin.agentId, taskId: origin.taskId };
  }
  const reported = Array.isArray(parsed.reported) ? parsed.reported.filter(isString) : [];
  const pending = Array.isArray(parsed.pending)
    ? parsed.pending.flatMap((item): OperatorPrompt[] =>
        isDynamicRecord(item) &&
        (item.kind === "question" || item.kind === "approval") &&
        typeof item.id === "number" &&
        typeof item.goalId === "number"
          ? [
              {
                key: `${item.goalId}/${item.kind}:${item.id}`,
                kind: item.kind,
                id: item.id,
                goalId: item.goalId,
                rowId: isString(item.rowId) ? item.rowId : null,
                cardId: isString(item.cardId) ? item.cardId : null,
              },
            ]
          : [],
      )
    : [];
  const finishedAt = isDynamicRecord(parsed.finishedAt)
    ? Object.fromEntries(
        Object.entries(parsed.finishedAt).filter((entry): entry is [string, number] => typeof entry[1] === "number"),
      )
    : {};
  const introduced = Array.isArray(parsed.introduced) ? parsed.introduced.filter(isString) : [];
  return { origins, reported, pending, finishedAt, introduced };
}

function setAsideDamagedState(path: string): boolean {
  let raw: string;
  try {
    raw = readFileSync(path, "utf8");
  } catch (error) {
    if (isMissingFileError(error)) return false;
    logger.error("Operator chat state is unreadable; the Operator stays off.");
    return true;
  }
  const decoded = (() => {
    try {
      return decodeChatState(JSON.parse(raw));
    } catch {
      return null;
    }
  })();
  if (decoded !== null) return false;
  try {
    renameSync(path, `${path}.damaged-${Date.now()}`);
    logger.error("Operator chat state was damaged and was moved aside; the Operator stays off until a restart.");
  } catch {
    logger.error("Operator chat state is damaged and could not be moved aside; the Operator stays off.");
  }
  return true;
}

function packagedOperatorFile(resourcesPath: string | null, name: string): string | null {
  if (!resourcesPath) return null;
  const path = join(resourcesPath, "operator", name);
  return existsSync(path) ? path : null;
}

function operatorBroker(resourcesPath: string | null, env: NodeJS.ProcessEnv): string | null {
  const file = process.platform === "win32" ? "dani-mcp.exe" : "dani-mcp";
  return env.DANI_OPERATOR_BROKER || packagedOperatorFile(resourcesPath, file);
}

export function operatorInstalled(resourcesPath: string | null): boolean {
  return operatorBroker(resourcesPath, process.env) !== null;
}

export async function startOperatorService(options: OperatorServiceOptions): Promise<OperatorService> {
  const env = options.env ?? process.env;
  const root = join(options.userData, "operator");
  const paths = operatorPaths(root);
  const keysDir = join(options.userData, "operator-keys");
  const appsLink = join(keysDir, "apps.json");
  const broker = operatorBroker(options.resourcesPath, env);
  const minutes = Math.max(
    MINIMUM_INTERVAL_MINUTES,
    Number(env.DANI_OPERATOR_INTERVAL_MINUTES) || DEFAULT_INTERVAL_MINUTES,
  );
  const statePath = join(root, "chat.json");
  const chatState = new PreferenceStore<ChatState>({
    path: statePath,
    defaultValue: { origins: {}, reported: [], pending: [], finishedAt: {}, introduced: [] },
    decode: decodeChatState,
  });
  const stateLost = setAsideDamagedState(statePath);
  if (!stateLost)
    await Effect.runPromise(chatState.load()).catch(() =>
      logger.warn("Operator chat state is unreadable; it starts empty."),
    );

  const secretPaths = [keysDir];
  const scrub = (text: string) => scrubPaths(text, secretPaths);
  const answered = new Set<string>();
  const inflight = new Set<Promise<unknown>>();
  let timer: NodeJS.Timeout | null = null;
  let soon: NodeJS.Timeout | null = null;
  let startup: NodeJS.Timeout | null = null;
  let wake: NodeJS.Timeout | null = null;
  let current: Promise<void> | null = null;
  let hermesFound: { at: number; path: string | null } | null = null;
  let slowQueue: Promise<unknown> = Promise.resolve();
  let reporting: Promise<void> = Promise.resolve();
  let shownStop: string | null = null;
  let lastCheck: number | null = null;
  let lastProblem: string | null = null;
  let offlineRetries = 0;
  let failures = 0;
  let stuckRuns = 0;
  let quietUntil = 0;
  let toldProblem: string | null = null;
  const abort = new AbortController();

  const hold = (on: boolean) => options.keepAwake(on && !abort.signal.aborted);

  const updateState = (change: (state: ChatState) => ChatState) => Effect.runPromise(chatState.update(change));

  async function hermes(): Promise<string | null> {
    if (hermesFound && (hermesFound.path || Date.now() - hermesFound.at < HERMES_RECHECK_MS)) return hermesFound.path;
    hermesFound = { at: Date.now(), path: await options.hermes() };
    return hermesFound.path;
  }

  function missing(): OperatorReply | null {
    if (stateLost) return { text: sourceText("status.agent.operatorStateLost") };
    if (!broker || !existsSync(broker)) return { text: sourceText("status.agent.operatorNotInstalled") };
    if (!hermesFound?.path) return { text: sourceText("status.agent.operatorNeedsHermes"), setup: "providers" };
    if (!options.appModelKey()) return { text: sourceText("status.agent.operatorNeedsAnthropic"), setup: "providers" };
    return options.apps.signedIn() ? null : { text: sourceText("status.agent.operatorNeedsComposio"), setup: "apps" };
  }

  function readBoard(goalIds: readonly number[]): OperatorBoard | null {
    try {
      return readOperatorBoard(paths.db, goalIds, Math.floor(Date.now() / 1000), options.apps.appName);
    } catch {
      logger.warn("Operator board is unreadable.");
      return null;
    }
  }

  const board = (goalIds: readonly number[]) => readBoard(goalIds) ?? EMPTY_BOARD;

  function stoppedReason(stopped: string | null): string | null {
    let tripped = "";
    try {
      tripped = existsSync(paths.trip)
        ? readFileSync(paths.trip, "utf8")
            .replace(/^\S+Z\s+/u, "")
            .trim()
        : "";
    } catch {
      tripped = "tripped";
    }
    const reason = tripped || stopped;
    return reason ? scrub(reason) : null;
  }

  function spend(): OperatorSpendLine | null {
    try {
      const { today, total } = ledgerTotals(
        existsSync(paths.ledger) ? readFileSync(paths.ledger, "utf8") : "",
        midnight(),
      );
      return { today, total, capDay: OPERATOR_CAPS.day, capTotal: OPERATOR_CAPS.total };
    } catch {
      return null;
    }
  }

  function track<T>(promise: Promise<T>): Promise<T> {
    inflight.add(promise);
    const done = () => inflight.delete(promise);
    promise.then(done, done);
    return promise;
  }

  function execBroker(command: string, args: readonly string[], timeout: number): Promise<string> {
    if (!broker) return Promise.reject(new Error("The operator broker is missing."));
    mkdirSync(paths.sandboxHome, { recursive: true, mode: 0o700 });
    return new Promise((resolve, reject) => {
      execFile(
        broker,
        [command, ...args, "--db", paths.db, "--task", OPERATOR_TASK],
        {
          cwd: paths.sandboxHome,
          env: { PATH: process.env.PATH ?? "", HOME: paths.sandboxHome, LANG: process.env.LANG ?? "C.UTF-8" },
          timeout,
          maxBuffer: 4 * 1024 * 1024,
        },
        (error, stdout) => {
          if (!error) {
            logger.info(`Operator broker ${command}: ok.`);
            resolve(String(stdout));
            return;
          }
          logger.warn(`Operator broker ${command} failed.`, { code: String(error.code ?? ""), killed: error.killed });
          reject(new Error(`The operator broker ${command} failed.`));
        },
      );
    });
  }

  const callBroker = (command: string, args: readonly string[]) => track(execBroker(command, args, BROKER_TIMEOUT_MS));

  function slowBroker(command: string, args: readonly string[]): Promise<string> {
    const call = slowQueue.then(() => execBroker(command, args, SEND_TIMEOUT_MS));
    slowQueue = call.catch(() => undefined);
    return track(call);
  }

  function settleCard(prompt: OperatorPrompt, state: UiBlockState): void {
    const origin = chatState.get().origins[String(prompt.goalId)];
    if (!origin || !prompt.cardId) return;
    try {
      options.settleCard(origin, prompt.cardId, state);
    } catch {
      logger.warn(`Operator could not update the request for goal #${prompt.goalId}.`);
    }
  }

  const closeCard = (prompt: OperatorPrompt) =>
    settleCard(prompt, { status: "closed", outcome: sourceText("status.agent.operatorCardClosed") });

  function postToGoal(
    goalId: number,
    text: string,
    notice?: OperatorNotice["kind"],
    card?: ConversationUiBlock | null,
    connect?: readonly string[],
  ): OperatorPost | null {
    const origin = chatState.get().origins[String(goalId)];
    if (!origin) return null;
    try {
      const posted = options.post(origin, text, card, connect);
      if (!posted) return null;
      if (origin.taskId !== null && posted.threadId === null)
        void updateState((state) => ({
          ...state,
          origins: Object.fromEntries(
            Object.entries(state.origins).map(([id, owner]) => [
              id,
              sameChat(owner, origin) ? { agentId: owner.agentId, taskId: null } : owner,
            ]),
          ),
        })).catch(() => undefined);
      if (notice)
        options.notify({
          kind: notice,
          agentId: origin.agentId,
          agentName: posted.agentName,
          threadId: posted.threadId,
        });
      return posted;
    } catch {
      logger.warn(`Operator report for goal #${goalId} failed.`);
      return null;
    }
  }

  async function reportOnce(): Promise<void> {
    if (stateLost) return;
    const state = chatState.get();
    const goalIds = Object.keys(state.origins).map(Number);
    if (goalIds.length === 0) {
      hold(false);
      return;
    }
    const read = readBoard(goalIds);
    if (!read) return;
    const { goals, events } = read;
    hold(goals.some((goal) => goal.status === "open"));
    const now = Date.now();
    const reported = new Set(state.reported);
    const open = new Set(events.map((event) => event.key));
    const keep = (item: OperatorPrompt) => open.has(item.key) || answered.has(item.key);
    const waiting = new Set(state.pending.filter(keep).map((item) => item.goalId));
    const posted: string[] = [];
    const asks: OperatorPrompt[] = [];
    for (const event of events) {
      if (isReported(reported, event.key)) continue;
      const ask = event.kind === "question" || event.kind === "approval" ? event : null;
      if (ask && waiting.has(ask.goalId)) continue;
      const card = operatorApprovalBlock(event);
      if (event.kind === "question" && event.connect.length > 0)
        postToGoal(event.goalId, sourceText("status.agent.appConnections"), undefined, null, event.connect);
      const post = postToGoal(event.goalId, operatorEventText(event), ask?.kind, card);
      if (!post) continue;
      posted.push(event.key);
      if (!ask) continue;
      waiting.add(ask.goalId);
      asks.push({
        key: ask.key,
        kind: ask.kind,
        id: ask.id,
        goalId: ask.goalId,
        rowId: post.rowId,
        cardId: card ? post.messageId : null,
      });
    }
    const finished = goals
      .filter((goal) => goal.status !== "open" && state.finishedAt[String(goal.id)] === undefined)
      .map((goal) => [String(goal.id), now] as const);
    const gone = new Set(
      Object.entries(state.finishedAt)
        .filter(([, at]) => now - at > KEEP_FINISHED_MS)
        .map(([goalId]) => goalId),
    );
    for (const item of state.pending) {
      if (!keep(item)) closeCard(item);
      const text =
        keep(item) || item.kind !== "approval"
          ? null
          : settledText(item, readOutcome(item.id), sourceText("status.agent.operatorTheApp"));
      if (text) postToGoal(item.goalId, text);
    }
    if (posted.length === 0 && finished.length === 0 && gone.size === 0 && state.pending.every(keep)) return;
    await updateState((latest) => ({
      ...latest,
      origins: Object.fromEntries(Object.entries(latest.origins).filter(([goalId]) => !gone.has(goalId))),
      reported: [...latest.reported, ...posted].filter((key) => !gone.has(goalOfKey(key))),
      pending: [...latest.pending.filter(keep), ...asks].filter((item) => !gone.has(String(item.goalId))),
      finishedAt: Object.fromEntries(
        [...Object.entries(latest.finishedAt), ...finished].filter(([goalId]) => !gone.has(goalId)),
      ),
    }));
    if (posted.length > 0) logger.info(`Operator reported ${posted.length} events.`);
  }

  function report(): Promise<void> {
    reporting = reporting.then(reportOnce).catch(() => logger.warn("Operator report pass failed."));
    return reporting;
  }

  function postToOpenChats(text: string): void {
    const { origins } = chatState.get();
    const told = new Set<string>();
    for (const goal of board(Object.keys(origins).map(Number)).goals) {
      const origin = origins[String(goal.id)];
      if (goal.status !== "open" || !origin || told.has(chatKey(origin))) continue;
      told.add(chatKey(origin));
      postToGoal(goal.id, text);
    }
  }

  function runProblem(result: OperatorRunResult): string | null {
    if (result.status === "skipped") return null;
    const other = () => sourceText("status.agent.operatorCauseOther", { detail: scrub(result.detail) });
    if (result.status !== "ran") return other();
    if (result.cause && hasCauseText(result.cause)) return sourceText(CAUSE_TEXT[result.cause]);
    if (result.detail !== RUN_LIMIT_REACHED && !/^stop (?:end_turn|max_turn_requests)$/u.test(result.detail))
      return other();
    return result.usd > 0 ? null : sourceText("status.agent.operatorNoModelAnswer");
  }

  function noteResult(result: OperatorRunResult, moved: boolean): void {
    if (result.status === "skipped" && result.offline) {
      lastProblem = sourceText("status.agent.operatorOffline");
      offlineRetries += 1;
      if (offlineRetries <= OFFLINE_QUICK_RETRIES) runSoon(RETRY_DELAY_MS);
      return;
    }
    offlineRetries = 0;
    const reason = runProblem(result);
    lastProblem = reason === null ? null : sourceText("status.agent.operatorCheckFailed", { reason });
    if (reason === null) {
      failures = 0;
      if (toldProblem !== null) postToOpenChats(sourceText("status.agent.operatorWorksAgain"));
      toldProblem = null;
      if (result.status !== "ran") return;
      const cutOff = result.detail !== "stop end_turn";
      stuckRuns = cutOff && !moved ? Math.min(stuckRuns + 1, MAX_STUCK_STEPS) : 0;
      quietUntil = stuckRuns > 0 ? Date.now() + minutes * 60_000 * 2 ** stuckRuns : 0;
      if (cutOff && moved) runSoon(NEW_WORK_DELAY_MS);
      return;
    }
    failures += 1;
    const stop = stoppedReason(board([]).stopped);
    if (!stop && failures < FAILURES_BEFORE_NOTE) {
      runSoon(RETRY_DELAY_MS);
      return;
    }
    const problem = stop
      ? sourceText("status.agent.operatorStopped", { reason: stop })
      : sourceText("status.agent.operatorFailing", { reason, minutes });
    if (problem === toldProblem) return;
    toldProblem = problem;
    if (stop) shownStop = stop;
    postToOpenChats(problem);
  }

  function workMark(): string {
    try {
      return readWorkMark(paths.db);
    } catch {
      return "";
    }
  }

  async function tick(): Promise<void> {
    const hermesPath = await hermes();
    const key = options.appModelKey();
    if (missing() !== null || !hermesPath || !broker || !key) return;
    const before = workMark();
    const result = await runOperatorOnce({
      root,
      hermes: hermesPath,
      broker,
      modelKey: key,
      appsLink,
      signal: abort.signal,
      log: (line) => logger.info(scrub(line)),
    });
    lastCheck = Date.now();
    if (result.status === "tripped") logger.error(`Operator TRIPPED: ${scrub(result.detail)}`);
    else logger.info(`Operator run ${result.status}: ${scrub(result.detail)}`);
    noteResult(result, workMark() !== before);
  }

  function runNow(): void {
    if (current || abort.signal.aborted) return;
    const watch = setInterval(() => void report(), REPORT_DURING_RUN_MS);
    watch.unref();
    current = tick()
      .catch((error: unknown) => logger.error("Operator run failed.", { error: scrub(String(error)) }))
      .finally(() => {
        clearInterval(watch);
        current = null;
        void report();
        wakeOnTime();
      });
  }

  function wakeOnTime(): void {
    if (wake) clearTimeout(wake);
    wake = null;
    if (abort.signal.aborted) return;
    let at: number | null = null;
    try {
      at = readNextWake(paths.db, Math.floor(Date.now() / 1000));
    } catch {
      logger.warn("Operator could not read the time of its next job.");
    }
    const delay = at === null ? 0 : at * 1000 - Date.now();
    if (delay <= 0 || delay > minutes * 60_000) return;
    wake = setTimeout(() => runSoon(0), delay + NEW_WORK_DELAY_MS);
    wake.unref();
  }

  function runSoon(delay: number): void {
    if (abort.signal.aborted) return;
    if (soon) clearTimeout(soon);
    soon = setTimeout(() => {
      soon = null;
      if (current) void current.then(() => runSoon(delay));
      else runNow();
    }, delay);
    soon.unref();
  }

  function chatGoalIds(origin: OperatorChatOrigin): number[] {
    return Object.entries(chatState.get().origins).flatMap(([goalId, owner]) =>
      sameChat(owner, origin) ? [Number(goalId)] : [],
    );
  }

  function chatPrompts(origin: OperatorChatOrigin): OperatorPrompt[] {
    const state = chatState.get();
    const mine = state.pending.filter((item) => {
      const owner = state.origins[String(item.goalId)];
      return owner !== undefined && sameChat(owner, origin);
    });
    if (mine.length === 0) return [];
    const open = new Set(board([...new Set(mine.map((item) => item.goalId))]).events.map((event) => event.key));
    return mine.filter((item) => open.has(item.key) || answered.has(item.key));
  }

  const dropPending = (prompt: OperatorPrompt) =>
    updateState((state) => ({ ...state, pending: state.pending.filter((other) => other.key !== prompt.key) })).catch(
      () => logger.warn(`Operator could not record the answer for goal #${prompt.goalId}.`),
    );

  async function reset(): Promise<string> {
    const stop = stoppedReason(board([]).stopped);
    if (!stop) return sourceText("status.agent.operatorNotStopped");
    if (shownStop !== stop) return sourceText("status.agent.operatorResetFirst");
    if (current) return sourceText("status.agent.operatorRunning");
    rmSync(paths.trip, { force: true });
    await callBroker("reset", []);
    shownStop = null;
    logger.info("Operator reset by the owner.");
    runSoon(NEW_WORK_DELAY_MS);
    return sourceText("status.agent.operatorResetDone");
  }

  async function closeJobs(closing: readonly number[]): Promise<void> {
    for (const goalId of closing) await callBroker("goal-close", [String(goalId)]);
    for (const item of chatState.get().pending) if (closing.includes(item.goalId)) closeCard(item);
    await updateState((state) => ({
      ...state,
      reported: [...state.reported, ...closing.map((goalId) => `${goalId}/finished:${goalId}`)],
      pending: state.pending.filter((item) => !closing.includes(item.goalId)),
    }));
    logger.info(`Operator closed ${closing.length} goals from a chat.`);
    void report();
  }

  function checkLine(): string {
    if (current) return sourceText("status.agent.operatorWorking");
    const line =
      lastCheck === null
        ? sourceText("status.agent.operatorNoCheckYet")
        : sourceText("status.agent.operatorLastCheck", { minutes: Math.floor((Date.now() - lastCheck) / 60_000) });
    return lastProblem ? `${line}\n\n${lastProblem}` : line;
  }

  async function autopilotCommand(origin: OperatorChatOrigin, command: AutopilotCommand): Promise<string> {
    if (command.kind === "show") {
      const shown = board(chatGoalIds(origin));
      shownStop = stoppedReason(shown.stopped);
      if (lastProblem && !shownStop) runSoon(NEW_WORK_DELAY_MS);
      return `${checkLine()}\n\n${operatorGoalsText({ ...shown, stopped: shownStop }, spend())}`;
    }
    if (command.kind === "reset") return reset();
    if (command.kind === "clear") {
      const closing = board(chatGoalIds(origin))
        .goals.filter((goal) => goal.status === "open")
        .map((goal) => goal.id);
      await closeJobs(closing);
      return sourceText("status.agent.operatorCleared", { count: closing.length });
    }
    if (command.kind === "stop") {
      if (command.id === null) return sourceText("status.agent.operatorStopWhich");
      const id = command.id;
      const open = board(chatGoalIds(origin)).goals.some((goal) => goal.id === id && goal.status === "open");
      if (!open) return sourceText("status.agent.operatorNoJob", { id });
      await closeJobs([id]);
      return sourceText("status.agent.operatorJobStopped", { id });
    }
    const output = await callBroker("goal-add", [brokerText(command.text)]).catch(() => null);
    const goalId = output === null ? undefined : /goal #(\d+)/u.exec(output)?.[1];
    if (!goalId) return sourceText("status.agent.operatorNotTaken");
    try {
      await updateState((state) => ({ ...state, origins: { ...state.origins, [goalId]: origin } }));
    } catch {
      logger.error(`Operator could not record goal #${goalId}; it closes the goal.`);
      await callBroker("goal-close", [goalId]).catch(() => logger.error(`Operator could not close goal #${goalId}.`));
      return sourceText("status.agent.operatorNotTaken");
    }
    logger.info(`Operator took goal #${goalId} from a chat.`);
    hold(true);
    runSoon(NEW_WORK_DELAY_MS);
    const stop = stoppedReason(board([]).stopped);
    if (stop) shownStop = stop;
    return [
      sourceText("status.agent.operatorTaken", { id: goalId }),
      stop ? sourceText("status.agent.operatorStopped", { reason: stop }) : "",
    ]
      .filter((part) => part !== "")
      .join("\n\n");
  }

  async function withIntro(origin: OperatorChatOrigin, answer: string): Promise<string> {
    const key = chatKey(origin);
    if (chatState.get().introduced.includes(key)) return answer;
    await updateState((state) => ({ ...state, introduced: [...state.introduced, key] })).catch(() =>
      logger.warn("Operator could not record that a chat saw the introduction."),
    );
    return `${answer}\n\n${sourceText("status.agent.operatorIntro")}`;
  }

  function readOutcome(approvalId: number): OperatorSendOutcome | null {
    try {
      return readSendOutcome(paths.db, approvalId);
    } catch {
      return null;
    }
  }

  function settledText(prompt: OperatorPrompt, outcome: OperatorSendOutcome | null, app: string): string | null {
    if (!outcome || outcome.effect === "verified") return null;
    if (outcome.effect === "failed")
      return sourceText("status.agent.operatorNotSent", { reason: scrub(outcome.effectWhy || outcome.approvalWhy) });
    if (outcome.effect !== null) return sourceText("status.agent.operatorUnconfirmed", { id: prompt.goalId, app });
    if (outcome.approval === "denied" || outcome.approval === "stale")
      return sourceText("status.agent.operatorNotSent", { reason: scrub(outcome.approvalWhy || outcome.approval) });
    return null;
  }

  function approveOutcome(
    prompt: OperatorPrompt,
    app: string,
    result: string | null,
  ): { retry: boolean; text: string | null } {
    if (result === "sent") return { retry: false, text: null };
    if (result?.startsWith("NOT sent:"))
      return {
        retry: false,
        text: sourceText("status.agent.operatorNotSent", { reason: scrub(result.slice("NOT sent:".length).trim()) }),
      };
    const outcome = readOutcome(prompt.id);
    if (outcome?.effect === "verified") return { retry: false, text: null };
    if (outcome && outcome.effect === null && outcome.approval === "pending") return { retry: true, text: null };
    return {
      retry: false,
      text:
        settledText(prompt, outcome, app) ?? sourceText("status.agent.operatorUnconfirmed", { id: prompt.goalId, app }),
    };
  }

  function approveInBackground(prompt: OperatorPrompt, app: string): void {
    void slowBroker("approve", [String(prompt.id), "--apps", appsLink])
      .then(
        (output) => /==> #\d+: (.*)/u.exec(output)?.[1]?.trim() ?? "",
        () => null,
      )
      .then(async (result) => {
        const { retry, text } = approveOutcome(prompt, app, result);
        logger.info(
          `Operator approval #${prompt.id}: ${result === "sent" ? "sent" : retry ? "not started" : "not sent"}.`,
        );
        if (retry) {
          answered.delete(prompt.key);
          settleCard(prompt, { status: "pending" });
          postToGoal(prompt.goalId, sourceText("status.agent.operatorTryAgain"));
          return;
        }
        if (text) postToGoal(prompt.goalId, text);
        await dropPending(prompt);
        runSoon(NEW_WORK_DELAY_MS);
      })
      .finally(() => void report());
  }

  async function answer({ prompt, action, text }: OperatorAnswer): Promise<string> {
    const event = board([prompt.goalId]).events.find((candidate) => candidate.key === prompt.key);
    const app = event?.kind === "approval" ? event.send.app : sourceText("status.agent.operatorTheApp");
    if (action === "approve") {
      settleCard(prompt, {
        status: "answered",
        response: { actionId: AUTOPILOT_SEND_ACTION },
        outcome: sourceText("status.agent.operatorCardApproved"),
      });
      approveInBackground(prompt, app);
      return sourceText("status.agent.operatorApproved", { id: prompt.goalId });
    }
    try {
      if (action === "answer") await callBroker("reply", [String(prompt.id), brokerText(text)]);
      else await callBroker("deny", [String(prompt.id)]);
    } catch (error) {
      answered.delete(prompt.key);
      throw error;
    }
    if (action === "deny")
      settleCard(prompt, {
        status: "answered",
        response: { actionId: AUTOPILOT_CANCEL_ACTION },
        outcome: sourceText("status.agent.operatorCardCancelled"),
      });
    await dropPending(prompt);
    if (action === "answer") runSoon(NEW_WORK_DELAY_MS);
    setTimeout(() => void report(), REPORT_AFTER_ANSWER_MS).unref();
    return action === "answer"
      ? sourceText("status.agent.operatorReplied", { id: prompt.goalId })
      : sourceText("status.agent.operatorDenied", { id: prompt.goalId });
  }

  const turn = (run: () => Promise<string | OperatorReply>) => (): Promise<OperatorReply> =>
    run()
      .catch(() => {
        logger.warn("Operator chat action failed.");
        return sourceText("status.agent.operatorTryAgain");
      })
      .then((reply) => (typeof reply === "string" ? { text: reply } : reply));

  const apps = new OperatorApps({
    call: options.apps.call,
    mode: (goalId) => {
      const origin = chatState.get().origins[String(goalId)];
      return origin ? operatorMode(options.mode(origin.agentId)) : "ask";
    },
  });
  await apps.listen(appsLink).catch((error: unknown) => {
    logger.error("Autopilot could not open its link to the apps.", { error: scrub(String(error)) });
  });

  timer = setInterval(() => {
    if (Date.now() >= quietUntil) runNow();
    else wakeOnTime();
  }, minutes * 60_000);
  void hermes();
  startup = setTimeout(() => {
    startup = null;
    void report();
    if (missing() !== null) return;
    if (Object.keys(chatState.get().origins).length > 0) runSoon(NEW_WORK_DELAY_MS);
  }, STARTUP_REPORT_DELAY_MS);
  startup.unref();
  logger.info(`Operator ready check: a run every ${minutes} minutes.`);

  return {
    chat: {
      claim({ origin, text, role, replyTo, latest }) {
        if (!operatorListens({ role, replyTo })) return null;
        const command = parseAutopilotCommand(text);
        if (command) {
          return turn(async () => {
            if (!hermesFound?.path) hermesFound = null;
            await hermes();
            const absent = missing() ?? (role === "signed-out" ? sourceText("status.agent.operatorSignIn") : null);
            return absent ?? withIntro(origin, await autopilotCommand(origin, command));
          });
        }
        if (role === "signed-out" || chatState.get().pending.length === 0 || missing() !== null) return null;
        const taken = takeOperatorAnswer(text, chatPrompts(origin), latest, answered);
        if (!taken) return null;
        const { answer: choice, repeat } = taken;
        if (repeat)
          return turn(async () => sourceText("status.agent.operatorAlreadyAnswered", { id: choice.prompt.goalId }));
        return turn(() => answer(choice));
      },
    },
    async stop() {
      if (timer) clearInterval(timer);
      if (soon) clearTimeout(soon);
      if (startup) clearTimeout(startup);
      if (wake) clearTimeout(wake);
      timer = null;
      soon = null;
      startup = null;
      abort.abort();
      options.keepAwake(false);
      const settled = Promise.allSettled([current, reporting, ...inflight]);
      await Promise.race([settled, new Promise((resolve) => setTimeout(resolve, STOP_BUDGET_MS).unref())]);
      apps.close();
    },
  };
}
