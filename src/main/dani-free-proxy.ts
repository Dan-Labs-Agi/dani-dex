import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createOpenBotLogger } from "@openbot/logging";

const logger = createOpenBotLogger("dani-free-proxy");

const PORT = 4190;
const BASE_URL = `http://127.0.0.1:${PORT}/v1`;
const READY_TIMEOUT_MS = 30_000;
const POLL_MS = 500;
const PROBE_TIMEOUT_MS = 2_000;

/** The local free-model router, once it answers. */
export interface DaniFreeProxy {
  /** File holding the client key the router minted for this install. */
  readonly apiKeyFile: string;
  readonly baseUrl: string;
  /** Whether this call started the router, or found one already answering. */
  readonly started: "now" | "already";
}

export interface DaniFreeProxyInput {
  readonly resourcesPath: string;
  readonly sourceRoot: string;
  readonly platform?: NodeJS.Platform;
  readonly architecture?: string;
  readonly home?: string;
  readonly env?: NodeJS.ProcessEnv;
}

function executableName(platform: NodeJS.Platform): string {
  return platform === "win32" ? "dani-free.exe" : "dani-free";
}

/**
 * Where the router binary can be, in order: the copy shipped beside the app,
 * the working tree's resources during development, and the gateway install.
 */
export function daniFreeBinaryCandidates(input: DaniFreeProxyInput): string[] {
  const platform = input.platform ?? process.platform;
  const architecture = input.architecture ?? process.arch;
  const name = executableName(platform);
  return [
    join(input.resourcesPath, "dani-free", platform, architecture, name),
    join(input.sourceRoot, "resources", "dani-free", platform, architecture, name),
    join(input.home ?? homedir(), ".dani", "bin", name),
  ];
}

export function resolveDaniFreeBinary(input: DaniFreeProxyInput): string | null {
  for (const candidate of daniFreeBinaryCandidates(input)) if (existsSync(candidate)) return candidate;
  return null;
}

/** The key file path this install uses, as the router itself reports it. */
export function daniFreeKeyFile(binary: string, env: NodeJS.ProcessEnv = process.env): string | null {
  const result = spawnSync(binary, ["key"], { encoding: "utf8", timeout: 10_000, env });
  if (result.status !== 0) return null;
  const path = result.stdout.trim().split("\n").pop()?.trim();
  return path && existsSync(path) ? path : null;
}

async function answers(baseUrl: string, apiKey: string | null): Promise<boolean> {
  try {
    const response = await fetch(`${baseUrl}/models`, {
      headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {},
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function waitForReady(binary: string, env: NodeJS.ProcessEnv): Promise<DaniFreeProxy | null> {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const apiKeyFile = daniFreeKeyFile(binary, env);
    if (apiKeyFile && (await answers(BASE_URL, readKey(apiKeyFile)))) {
      return { apiKeyFile, baseUrl: BASE_URL, started: "now" };
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  return null;
}

function readKey(path: string): string | null {
  try {
    return readFileSync(path, "utf8").trim() || null;
  } catch {
    return null;
  }
}

let pending: Promise<DaniFreeProxy | null> | null = null;

/**
 * Make sure the local free-model router is answering, starting it from the
 * copy that ships with the app when it is not. Returns null when the binary is
 * missing or never becomes ready; the caller then leaves the route alone
 * rather than pointing the app at a port nothing listens on.
 */
export function startDaniFreeProxy(input: DaniFreeProxyInput): Promise<DaniFreeProxy | null> {
  if (pending) return pending;
  const started = (async (): Promise<DaniFreeProxy | null> => {
    const env = input.env ?? process.env;
    const binary = resolveDaniFreeBinary(input);
    if (!binary) {
      logger.info("No Dani Free router ships with this build, so the local route stays off.");
      return null;
    }
    const existingKeyFile = daniFreeKeyFile(binary, env);
    if (existingKeyFile && (await answers(BASE_URL, readKey(existingKeyFile)))) {
      return { apiKeyFile: existingKeyFile, baseUrl: BASE_URL, started: "already" };
    }
    logger.info("Starting the Dani Free router.", { binary });
    const child = spawn(binary, ["start", "--port", String(PORT)], { detached: true, stdio: "ignore", env });
    child.unref();
    const ready = await waitForReady(binary, env);
    if (!ready) logger.warn("The Dani Free router did not answer within 30 seconds.", { binary });
    return ready;
  })().finally(() => {
    pending = null;
  });
  pending = started;
  return started;
}
