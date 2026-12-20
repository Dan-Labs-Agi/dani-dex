import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createOpenBotLogger } from "@openbot/logging";
import { runOperatorOnce } from "../backend/operator/operator-run";

const logger = createOpenBotLogger("operator");

const DEFAULT_INTERVAL_MINUTES = 5;
/** Same floor as routines (ROUTINE_MINIMUM_INTERVAL_MINUTES). */
const MINIMUM_INTERVAL_MINUTES = 3;

export interface OperatorServiceOptions {
  /** The app's user data folder; the operator keeps its own folder inside it. */
  readonly userData: string;
  /** The Hermes the app installed, or null when it isn't installed yet. */
  readonly hermes: () => Promise<string | null>;
  readonly env?: NodeJS.ProcessEnv;
}

export interface OperatorService {
  readonly stop: () => Promise<void>;
}

/**
 * The long-horizon operator: every few minutes, one locked Hermes run on the open goals (see operator-run.ts).
 * Off unless DANI_OPERATOR=1. ponytail: settings come from the environment and key files until the Operator page
 * (keys in secret storage, connect, approvals) lands; nothing here is reachable from the renderer.
 */
export function startOperatorService(options: OperatorServiceOptions): OperatorService | null {
  const env = options.env ?? process.env;
  if (env.DANI_OPERATOR !== "1") return null;
  const broker = env.DANI_OPERATOR_BROKER;
  const modelKeyFile = env.DANI_OPERATOR_MODEL_KEY_FILE;
  const composioKeyFile = env.DANI_OPERATOR_COMPOSIO_KEY_FILE;
  if (!broker || !modelKeyFile || !composioKeyFile) {
    logger.warn(
      "The operator is on but not configured: it needs DANI_OPERATOR_BROKER, DANI_OPERATOR_MODEL_KEY_FILE and DANI_OPERATOR_COMPOSIO_KEY_FILE.",
    );
    return null;
  }
  const minutes = Math.max(
    MINIMUM_INTERVAL_MINUTES,
    Number(env.DANI_OPERATOR_INTERVAL_MINUTES) || DEFAULT_INTERVAL_MINUTES,
  );
  const root = join(options.userData, "operator");
  const abort = new AbortController();
  let current: Promise<void> | null = null;

  const tick = async () => {
    const hermes = await options.hermes();
    if (!hermes) {
      logger.warn("Operator run skipped: Hermes is not installed.");
      return;
    }
    const result = await runOperatorOnce({
      root,
      hermes,
      broker,
      // Read at each run, held only in memory and in the Hermes process environment.
      modelKey: readFileSync(modelKeyFile, "utf8").trim(),
      composioKeyFile,
      signal: abort.signal,
      log: (line) => logger.info(line),
    });
    // Status lines only: ids, costs, tool names. Never goal or mail text.
    if (result.status === "tripped") logger.error(`Operator TRIPPED: ${result.detail}`);
    else logger.info(`Operator run ${result.status}: ${result.detail}`);
  };

  const timer = setInterval(() => {
    if (current || abort.signal.aborted) return; // one run at a time; an overlapping tick is skipped
    current = tick()
      .catch((error: unknown) => logger.error("Operator run failed.", { error: String(error) }))
      .finally(() => {
        current = null;
      });
  }, minutes * 60_000);
  logger.info(`Operator on: a run every ${minutes} minutes.`);

  return {
    stop: async () => {
      clearInterval(timer);
      abort.abort();
      await current;
    },
  };
}
