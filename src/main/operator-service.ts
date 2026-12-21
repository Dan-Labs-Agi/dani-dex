import { execFile } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { type GoalCommand, parseGoalCommand } from "@openbot/contracts/agent-goal-command";
import type { OperatorKeyKind, OperatorSaveKeyInput, OperatorSettings } from "@openbot/contracts/ipc";
import { isBoolean, isDynamicRecord, isString } from "@openbot/contracts/runtime-values";
import { sourceText } from "@openbot/i18n/source";
import { createOpenBotLogger } from "@openbot/logging";
import { Effect } from "effect";
import {
  OPERATOR_TASK,
  type OperatorBoard,
  type OperatorSend,
  readOperatorBoard,
  readSendOutcome,
} from "../backend/operator/operator-board";
import {
  type OperatorChat,
  type OperatorChatOrigin,
  type OperatorNotice,
  type OperatorPost,
  type OperatorSpendLine,
  operatorEventText,
  operatorGoalsText,
  parseApprovalReply,
} from "../backend/operator/operator-chat";
import {
  ledgerTotals,
  midnight,
  OPERATOR_CAPS,
  operatorPaths,
  runOperatorOnce,
} from "../backend/operator/operator-run";
import { PreferenceStore } from "./preference-file";

const logger = createOpenBotLogger("operator");

const DEFAULT_INTERVAL_MINUTES = 5;
const MINIMUM_INTERVAL_MINUTES = 3;
const BROKER_TIMEOUT_MS = 30_000;
const SEND_TIMEOUT_MS = 120_000;
const HERMES_RECHECK_MS = 60_000;
const DETAIL_LIMIT = 300;
const TOOLS_FILE = "composio-tools.json";

export interface OperatorServiceOptions {
  readonly userData: string;
  readonly resourcesPath: string | null;
  readonly hermes: () => Promise<string | null>;
  readonly appModelKey: () => string | null;
  readonly post: (origin: OperatorChatOrigin, text: string) => OperatorPost | null;
  readonly notify: (notice: OperatorNotice) => void;
  readonly env?: NodeJS.ProcessEnv;
}

export interface OperatorService {
  readonly chat: OperatorChat;
  readonly settings: () => Promise<OperatorSettings>;
  readonly setEnabled: (enabled: boolean) => Promise<OperatorSettings>;
  readonly saveKey: (input: OperatorSaveKeyInput) => Promise<OperatorSettings>;
  readonly stop: () => Promise<void>;
}

interface Pending {
  kind: "question" | "approval";
  id: number;
  goalId: number;
}

interface ChatState {
  origins: Record<string, OperatorChatOrigin>;
  reported: string[];
  pending: Pending[];
}

const KEY_FORMAT: Record<OperatorKeyKind, RegExp> = {
  anthropic: /^\S{20,}$/u,
  composio: /^ak_\S+$/u,
};

const EMPTY_BOARD: OperatorBoard = { stopped: null, goals: [], events: [] };

function fileHasContent(path: string): boolean {
  try {
    return statSync(path).size > 0;
  } catch {
    return false;
  }
}

function brokerText(text: string): string {
  return text.startsWith("-") ? ` ${text}` : text;
}

const sameChat = (left: OperatorChatOrigin, right: OperatorChatOrigin) =>
  left.agentId === right.agentId && left.taskId === right.taskId;

const pendingKey = (item: Pending) => `${item.kind}:${item.id}`;

function decodeChatState(parsed: unknown): ChatState | null {
  if (!isDynamicRecord(parsed) || parsed.version !== 1 || !isDynamicRecord(parsed.origins)) return null;
  const origins: Record<string, OperatorChatOrigin> = {};
  for (const [goalId, origin] of Object.entries(parsed.origins)) {
    if (isDynamicRecord(origin) && isString(origin.agentId) && (origin.taskId === null || isString(origin.taskId)))
      origins[goalId] = { agentId: origin.agentId, taskId: origin.taskId };
  }
  const reported = Array.isArray(parsed.reported) ? parsed.reported.filter(isString) : [];
  const pending = Array.isArray(parsed.pending)
    ? parsed.pending.flatMap((item): Pending[] =>
        isDynamicRecord(item) &&
        (item.kind === "question" || item.kind === "approval") &&
        typeof item.id === "number" &&
        typeof item.goalId === "number"
          ? [{ kind: item.kind, id: item.id, goalId: item.goalId }]
          : [],
      )
    : [];
  return { origins, reported, pending };
}

export async function startOperatorService(options: OperatorServiceOptions): Promise<OperatorService> {
  const env = options.env ?? process.env;
  const root = join(options.userData, "operator");
  const paths = operatorPaths(root);
  const keysDir = join(options.userData, "operator-keys");
  const keyFile: Record<OperatorKeyKind, string> = {
    anthropic: env.DANI_OPERATOR_MODEL_KEY_FILE || join(keysDir, "anthropic.key"),
    composio: env.DANI_OPERATOR_COMPOSIO_KEY_FILE || join(keysDir, "composio.key"),
  };
  const toolsFile = join(dirname(keyFile.composio), TOOLS_FILE);
  const packaged = (name: string): string | null => {
    if (!options.resourcesPath) return null;
    const path = join(options.resourcesPath, "operator", name);
    return existsSync(path) ? path : null;
  };
  const broker = env.DANI_OPERATOR_BROKER || packaged("dani-mcp");
  const minutes = Math.max(
    MINIMUM_INTERVAL_MINUTES,
    Number(env.DANI_OPERATOR_INTERVAL_MINUTES) || DEFAULT_INTERVAL_MINUTES,
  );
  const settingsFile = new PreferenceStore<{ enabled: boolean }>({
    path: join(options.userData, "operator-settings.json"),
    defaultValue: { enabled: false },
    decode: (parsed) =>
      isDynamicRecord(parsed) && parsed.version === 1 && isBoolean(parsed.enabled) ? { enabled: parsed.enabled } : null,
  });
  const chatState = new PreferenceStore<ChatState>({
    path: join(root, "chat.json"),
    defaultValue: { origins: {}, reported: [], pending: [] },
    decode: decodeChatState,
  });
  await Effect.runPromise(settingsFile.load()).catch((error: unknown) =>
    logger.warn("Operator settings are unreadable; the operator stays off.", { error: String(error) }),
  );
  await Effect.runPromise(chatState.load()).catch((error: unknown) =>
    logger.warn("Operator chat state is unreadable; it starts empty.", { error: String(error) }),
  );

  let enabled = env.DANI_OPERATOR === "1" || settingsFile.get().enabled;
  let timer: NodeJS.Timeout | null = null;
  let current: Promise<void> | null = null;
  let hermesFound: { at: number; path: string | null } | null = null;
  let brokerQueue: Promise<unknown> = Promise.resolve();
  let reporting: Promise<void> = Promise.resolve();
  const abort = new AbortController();

  const scrub = (text: string) =>
    [keysDir, keyFile.anthropic, keyFile.composio]
      .reduce((result, secretPath) => result.split(secretPath).join("<keys>"), text)
      .slice(0, DETAIL_LIMIT);

  const updateState = (change: (state: ChatState) => ChatState) => Effect.runPromise(chatState.update(change));

  function ensureToolsFile(): void {
    if (existsSync(toolsFile) || dirname(keyFile.composio) !== keysDir) return;
    const source = env.DANI_OPERATOR_COMPOSIO_TOOLS || packaged(TOOLS_FILE);
    if (!source || !existsSync(source)) return;
    try {
      mkdirSync(keysDir, { recursive: true, mode: 0o700 });
      copyFileSync(source, toolsFile);
      chmodSync(toolsFile, 0o600);
    } catch {
      logger.warn("Operator could not copy the Composio tool list.");
    }
  }

  async function hermes(): Promise<string | null> {
    if (hermesFound && (hermesFound.path || Date.now() - hermesFound.at < HERMES_RECHECK_MS)) return hermesFound.path;
    hermesFound = { at: Date.now(), path: await options.hermes() };
    return hermesFound.path;
  }

  function modelKey(): string | null {
    if (fileHasContent(keyFile.anthropic)) return readFileSync(keyFile.anthropic, "utf8").trim();
    return options.appModelKey();
  }

  function ready(): boolean {
    if (!enabled || abort.signal.aborted || !broker || !existsSync(broker) || !hermesFound?.path) return false;
    if (!fileHasContent(keyFile.composio) || (!fileHasContent(keyFile.anthropic) && !options.appModelKey()))
      return false;
    ensureToolsFile();
    return existsSync(toolsFile);
  }

  function board(goalIds: readonly number[]): OperatorBoard {
    try {
      return readOperatorBoard(paths.db, goalIds, Math.floor(Date.now() / 1000));
    } catch {
      logger.warn("Operator board is unreadable.");
      return EMPTY_BOARD;
    }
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

  function callBroker(command: string, args: readonly string[], timeout = BROKER_TIMEOUT_MS): Promise<string> {
    const call = brokerQueue.then(() => execBroker(command, args, timeout));
    brokerQueue = call.catch(() => undefined);
    return call;
  }

  function postToGoal(goalId: number, text: string, notice?: OperatorNotice["kind"]): boolean {
    const origin = chatState.get().origins[String(goalId)];
    if (!origin) return false;
    try {
      const posted = options.post(origin, text);
      if (!posted) return false;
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
      return true;
    } catch {
      logger.warn(`Operator report for goal #${goalId} failed.`);
      return false;
    }
  }

  async function reportOnce(): Promise<void> {
    const state = chatState.get();
    const goalIds = Object.keys(state.origins).map(Number);
    if (goalIds.length === 0) return;
    const { events } = board(goalIds);
    const reported = new Set(state.reported);
    const open = new Set(events.map((event) => event.key));
    const posted = events.filter(
      (event) =>
        !reported.has(event.key) &&
        postToGoal(
          event.goalId,
          operatorEventText(event),
          event.kind === "question" || event.kind === "approval" ? event.kind : undefined,
        ),
    );
    const asks = posted.flatMap((event): Pending[] =>
      event.kind === "question" || event.kind === "approval"
        ? [{ kind: event.kind, id: event.id, goalId: event.goalId }]
        : [],
    );
    if (posted.length === 0 && state.pending.every((item) => open.has(pendingKey(item)))) return;
    await updateState((latest) => ({
      ...latest,
      reported: [...latest.reported, ...posted.map((event) => event.key)],
      pending: [...latest.pending.filter((item) => open.has(pendingKey(item))), ...asks],
    }));
    if (posted.length > 0) logger.info(`Operator reported ${posted.length} events.`);
  }

  function report(): Promise<void> {
    reporting = reporting.then(reportOnce).catch(() => logger.warn("Operator report pass failed."));
    return reporting;
  }

  async function tick(): Promise<void> {
    const hermesPath = await hermes();
    ensureToolsFile();
    const key = modelKey();
    if (!hermesPath || !broker || !key || !fileHasContent(keyFile.composio)) {
      logger.warn("Operator run skipped: Hermes, the broker or a key is missing.");
      return;
    }
    const result = await runOperatorOnce({
      root,
      hermes: hermesPath,
      broker,
      modelKey: key,
      composioKeyFile: keyFile.composio,
      signal: abort.signal,
      log: (line) => logger.info(line),
    });
    if (result.status === "tripped") logger.error(`Operator TRIPPED: ${scrub(result.detail)}`);
    else logger.info(`Operator run ${result.status}: ${scrub(result.detail)}`);
  }

  function schedule(): void {
    if (timer) clearInterval(timer);
    timer = null;
    if (!enabled || abort.signal.aborted) return;
    void hermes();
    timer = setInterval(() => {
      if (current || abort.signal.aborted) return;
      current = tick()
        .catch((error: unknown) => logger.error("Operator run failed.", { error: scrub(String(error)) }))
        .finally(() => {
          current = null;
          void report();
        });
    }, minutes * 60_000);
    logger.info(`Operator on: a run every ${minutes} minutes.`);
  }

  function chatGoalIds(origin: OperatorChatOrigin): number[] {
    return Object.entries(chatState.get().origins).flatMap(([goalId, owner]) =>
      sameChat(owner, origin) ? [Number(goalId)] : [],
    );
  }

  function openPending(origin: OperatorChatOrigin): { item: Pending; send: OperatorSend | null } | null {
    const state = chatState.get();
    const mine = state.pending.filter((item) => {
      const owner = state.origins[String(item.goalId)];
      return owner !== undefined && sameChat(owner, origin);
    });
    if (mine.length === 0) return null;
    const events = board(mine.map((item) => item.goalId)).events;
    const item = mine.findLast((candidate) => events.some((event) => event.key === pendingKey(candidate)));
    if (!item) return null;
    const event = events.find((candidate) => candidate.key === pendingKey(item));
    return { item, send: event?.kind === "approval" ? event.send : null };
  }

  const dropPending = (item: Pending) =>
    updateState((state) => ({
      ...state,
      pending: state.pending.filter((other) => pendingKey(other) !== pendingKey(item)),
    }));

  const keepPending = (item: Pending) =>
    updateState((state) => ({
      ...state,
      pending: [...state.pending.filter((other) => pendingKey(other) !== pendingKey(item)), item],
    }));

  async function goalCommand(origin: OperatorChatOrigin, command: GoalCommand): Promise<string> {
    if (command.kind === "show") return operatorGoalsText(board(chatGoalIds(origin)), spend());
    if (command.kind === "clear") {
      const closing = board(chatGoalIds(origin))
        .goals.filter((goal) => goal.status === "open")
        .map((goal) => goal.id);
      for (const goalId of closing) await callBroker("goal-close", [String(goalId)]);
      await updateState((state) => ({
        ...state,
        reported: [...state.reported, ...closing.map((goalId) => `finished:${goalId}`)],
        pending: state.pending.filter((item) => !closing.includes(item.goalId)),
      }));
      logger.info(`Operator closed ${closing.length} goals from a chat.`);
      return sourceText("status.agent.operatorCleared", { count: closing.length });
    }
    const output = await callBroker("goal-add", [brokerText(command.text)]).catch(() => null);
    const goalId = output === null ? undefined : /goal #(\d+)/u.exec(output)?.[1];
    if (!goalId) return sourceText("status.agent.operatorNotTaken");
    await updateState((state) => ({ ...state, origins: { ...state.origins, [goalId]: origin } }));
    logger.info(`Operator took goal #${goalId} from a chat.`);
    const stopped = board([]).stopped;
    return [
      sourceText("status.agent.operatorTaken", { id: goalId, text: command.text }),
      stopped ? sourceText("status.agent.operatorStopped", { reason: stopped }) : "",
    ]
      .filter((part) => part !== "")
      .join("\n\n");
  }

  function sendOutcomeText(item: Pending, result: string, send: OperatorSend | null): string | null {
    if (result === "sent") return null;
    if (result.startsWith("NOT sent:"))
      return sourceText("status.agent.operatorNotSent", { reason: result.slice("NOT sent:".length).trim() });
    const outcome = (() => {
      try {
        return readSendOutcome(paths.db, item.id);
      } catch {
        return null;
      }
    })();
    if (outcome?.state === "verified") return null;
    if (outcome?.state === "failed" && outcome.why)
      return sourceText("status.agent.operatorNotSent", { reason: outcome.why });
    return sourceText("status.agent.operatorUnconfirmed", { id: item.goalId, app: send?.app ?? "" });
  }

  function approveInBackground(item: Pending, send: OperatorSend | null): void {
    ensureToolsFile();
    callBroker("approve", [String(item.id), "--composio-key", keyFile.composio], SEND_TIMEOUT_MS)
      .then((output) => {
        const result = /==> #\d+: (.*)/u.exec(output)?.[1]?.trim() ?? "";
        logger.info(`Operator approval #${item.id}: ${result === "sent" ? "sent" : "not sent"}.`);
        const text = sendOutcomeText(item, result, send);
        if (text) postToGoal(item.goalId, text);
      })
      .catch(async () => {
        await keepPending(item).catch(() => undefined);
        postToGoal(item.goalId, sourceText("status.agent.operatorTryAgain"));
      })
      .finally(() => void report());
  }

  async function answer({ item, send }: { item: Pending; send: OperatorSend | null }, text: string): Promise<string> {
    if (item.kind === "question") {
      await callBroker("reply", [String(item.id), brokerText(text.trim())]);
      await dropPending(item);
      void report();
      return sourceText("status.agent.operatorReplied", { id: item.goalId });
    }
    const target = { id: item.goalId, app: send?.app ?? "", recipient: send?.recipient ?? "" };
    const decision = parseApprovalReply(text);
    if (!decision) return sourceText("status.agent.operatorYesOrNo", { id: item.goalId });
    await dropPending(item);
    if (decision === "approve") {
      approveInBackground(item, send);
      return sourceText("status.agent.operatorApproved", target);
    }
    await callBroker("deny", [String(item.id)]).catch(async (error: unknown) => {
      await keepPending(item);
      throw error;
    });
    void report();
    return sourceText("status.agent.operatorDenied", target);
  }

  const tryAgain = () => {
    logger.warn("Operator chat action failed.");
    return sourceText("status.agent.operatorTryAgain");
  };

  async function settings(): Promise<OperatorSettings> {
    return {
      enabled,
      anthropicKey: fileHasContent(keyFile.anthropic) ? "saved" : options.appModelKey() ? "app" : "missing",
      composioKey: fileHasContent(keyFile.composio) ? "saved" : "missing",
      hermesFound: (await hermes()) !== null,
      brokerFound: broker !== null && existsSync(broker),
    };
  }

  schedule();
  return {
    chat: {
      claim(origin, text) {
        if (!enabled) return null;
        const command = parseGoalCommand(text);
        const pending = command || text.trimStart().startsWith("/") ? null : openPending(origin);
        if ((!command && !pending) || !ready()) return null;
        if (command) return () => goalCommand(origin, command).catch(tryAgain);
        return pending ? () => answer(pending, text).catch(tryAgain) : null;
      },
    },
    settings,
    async setEnabled(next) {
      await Effect.runPromise(settingsFile.set({ enabled: next }));
      enabled = next;
      schedule();
      if (!next) logger.info("Operator off.");
      return settings();
    },
    async saveKey({ kind, value }) {
      if (!KEY_FORMAT[kind].test(value)) throw new Error(sourceText("error.app.operatorKeyInvalid"));
      mkdirSync(keysDir, { recursive: true, mode: 0o700 });
      chmodSync(keysDir, 0o700);
      const path = join(keysDir, `${kind}.key`);
      const temporary = `${path}.${process.pid}.tmp`;
      writeFileSync(temporary, value, { mode: 0o600 });
      chmodSync(temporary, 0o600);
      renameSync(temporary, path);
      logger.info(`Operator ${kind} key saved.`);
      if (kind === "composio") {
        ensureToolsFile();
        await callBroker("account-sync", ["--composio-key", keyFile.composio], SEND_TIMEOUT_MS).catch(() => undefined);
      }
      return settings();
    },
    async stop() {
      if (timer) clearInterval(timer);
      timer = null;
      abort.abort();
      await current;
    },
  };
}
