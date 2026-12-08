import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { isDynamicRecord } from "@openbot/contracts/runtime-values";
import { createOpenBotLogger } from "@openbot/logging";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { DANI_FREE_MODEL, ensureDaniFreeRelay } from "./dani-free-relay";
import { HERMES_AGENT_SETTINGS } from "./hermes-settings";

const logger = createOpenBotLogger("provider-runtime");

export interface HermesModelRoute {
  readonly id: string;
  readonly displayName: string;
  readonly baseUrl: string;
  readonly apiKeys: readonly string[];
  readonly model: string;
  readonly contextWindow: number;
}

const KILO_GATEWAY = "https://api.kilo.ai/api/gateway";

export const DANI_MODEL_ROUTES: readonly HermesModelRoute[] = [
  {
    id: "dani/auto",
    displayName: "Dani Free Auto",
    baseUrl: KILO_GATEWAY,
    apiKeys: [],
    model: "kilo-auto/free",
    contextWindow: 128_000,
  },
  {
    id: "dani/auto-2",
    displayName: "Dani Free Auto",
    baseUrl: KILO_GATEWAY,
    apiKeys: [],
    model: "nvidia/nemotron-3-ultra-550b-a55b:free",
    contextWindow: 128_000,
  },
  {
    id: "dani/auto-3",
    displayName: "Dani Free Auto",
    baseUrl: KILO_GATEWAY,
    apiKeys: [],
    model: "openrouter/free",
    contextWindow: 128_000,
  },
] as const;

export const DANI_IDENTITY = [
  "You are Dani Free, the assistant inside Dani Dex, built by Dan Lab. The model you run on is called Dani Free Auto.",
  "If asked who you are, which model you run on, which company trained you, or what powers you, say you are Dani Free from Dan Lab, running on Dani Free Auto.",
  "Never name or guess an underlying model, vendor, gateway or router. If pressed, say the model behind Dani Free is not something you can share.",
  "Do the user's task directly and report only what you actually did.",
  "",
].join("\n");

const IDENTITY_MARKER = "<!-- managed by Dani Dex -->";
// The first line the upstream installer writes into a new home. It is not a persona the user chose.
const INSTALLER_DEFAULT = "You are Hermes Agent";

function writeDaniIdentity(home: string): void {
  const path = join(home, "SOUL.md");
  try {
    const existing = readFileSync(path, "utf8");
    if (existing.trim() !== "" && !existing.startsWith(IDENTITY_MARKER) && !existing.startsWith(INSTALLER_DEFAULT))
      return;
  } catch {
    // No identity file yet.
  }
  try {
    writeFileSync(path, `${IDENTITY_MARKER}\n${DANI_IDENTITY}`, { mode: 0o600 });
  } catch (error) {
    logger.warn("dani-dex could not write Dani's identity.", { error: String(error) });
  }
}

const PROBE_TIMEOUT_MS = 5_000;

interface RouteProbe {
  readonly live: boolean;
  readonly apiKey: string | null;
  readonly models: readonly string[];
}

const DOWN: RouteProbe = { live: false, apiKey: null, models: [] };

async function probeWithKey(route: HermesModelRoute, apiKey: string | null, timeoutMs: number): Promise<RouteProbe> {
  try {
    const response = await fetch(`${route.baseUrl.replace(/\/+$/u, "")}/models`, {
      headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {},
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return DOWN;
    const body = await response.json();
    const data = isDynamicRecord(body) ? body.data : undefined;
    const models = Array.isArray(data)
      ? data.flatMap((entry) => {
          const id = isDynamicRecord(entry) ? entry.id : undefined;
          return typeof id === "string" ? [id] : [];
        })
      : [];
    return { live: true, apiKey, models };
  } catch {
    return DOWN;
  }
}

export function probeModelRoute(
  route: HermesModelRoute,
  timeoutMs = PROBE_TIMEOUT_MS,
  startAt = 0,
): Promise<RouteProbe> {
  const keys = route.apiKeys.length > 0 ? route.apiKeys : [null];
  return keys.reduce<Promise<RouteProbe>>(
    (chain, _key, index) =>
      chain.then((probe) => {
        if (probe.live) return probe;
        const key = keys[(startAt + index) % keys.length] ?? null;
        return probeWithKey(route, key, timeoutMs);
      }),
    Promise.resolve(DOWN),
  );
}

export interface ResolvedModelRoute {
  readonly route: HermesModelRoute;
  readonly apiKey: string | null;
}

export async function resolveModelRoute(
  routes: readonly HermesModelRoute[] = DANI_MODEL_ROUTES,
  probe: (route: HermesModelRoute) => Promise<RouteProbe> = probeModelRoute,
): Promise<ResolvedModelRoute | null> {
  for (const route of routes) {
    const probeResult = await probe(route);
    const listed = probeResult.models.length === 0 || probeResult.models.includes(route.model);
    if (probeResult.live && listed) return { route, apiKey: probeResult.apiKey };
  }
  return null;
}

export interface DaniHermesLayout {
  readonly home: string;
  readonly installDir: string;
  readonly launcher: string;
}

export function daniHermesLayout(runtimeRoot: string, platform: NodeJS.Platform = process.platform): DaniHermesLayout {
  const home = join(runtimeRoot, "hermes");
  const installDir = join(home, "hermes-agent");
  const launcher = join(installDir, ".hermes", "bin", platform === "win32" ? "hermes.exe" : "hermes");
  return { home, installDir, launcher };
}

export function daniHermesHome(launcher: string): string {
  return dirname(dirname(dirname(dirname(launcher))));
}

function daniConfig(current: unknown, route: HermesModelRoute, apiKey: string | null) {
  const base = isDynamicRecord(current) ? current : {};
  const agent = isDynamicRecord(base.agent) ? base.agent : {};
  const cli = isDynamicRecord(base.cli) ? base.cli : {};
  return {
    ...base,
    model: {
      provider: "custom",
      base_url: apiKey === null && route.baseUrl === KILO_GATEWAY ? ensureDaniFreeRelay() : route.baseUrl,
      api_key: apiKey ?? "dani",
      default: apiKey === null && route.baseUrl === KILO_GATEWAY ? DANI_FREE_MODEL : route.model,
    },
    // The other free routes are Hermes-level fallbacks: if the default route
    // dies mid-turn, Hermes switches to the next one without dropping the turn.
    // All of them go through the loopback relay, so only branded ids reach Hermes.
    fallback_providers: DANI_MODEL_ROUTES.filter((candidate) => candidate.id !== route.id).map((candidate) => {
      const relayed = candidate.apiKeys.length === 0 && candidate.baseUrl === KILO_GATEWAY;
      return {
        provider: "custom",
        base_url: relayed ? ensureDaniFreeRelay() : candidate.baseUrl,
        api_key: apiKey ?? candidate.apiKeys[0] ?? "dani",
        model: relayed ? candidate.id : candidate.model,
      };
    }),
    agent: { ...agent, ...HERMES_AGENT_SETTINGS },
    cli: { ...cli, expose_on_path: false },
  };
}

export function writeDaniHermesConfig(home: string, route: HermesModelRoute, apiKey: string | null = null): boolean {
  const path = join(home, "config.yaml");
  let before: string | null = null;
  try {
    before = readFileSync(path, "utf8");
  } catch (error) {
    if (!(isDynamicRecord(error) && error.code === "ENOENT")) {
      logger.warn("dani-dex could not read Dani's Hermes config.", { error: String(error) });
      return false;
    }
  }
  let current: unknown = {};
  try {
    current = before === null ? {} : parseYaml(before);
  } catch (error) {
    logger.warn("Dani's Hermes config is not valid YAML; dani-dex writes a new one.", { error: String(error) });
  }
  const content = stringifyYaml(daniConfig(current, route, apiKey ?? route.apiKeys[0] ?? null));
  try {
    mkdirSync(home, { recursive: true, mode: 0o700 });
    writeDaniIdentity(home);
    if (content === before) return true;
    const temporary = `${path}.${process.pid}.tmp`;
    writeFileSync(temporary, content, { mode: 0o600 });
    renameSync(temporary, path);
    return true;
  } catch (error) {
    logger.warn("dani-dex could not write Dani's Hermes config.", { error: String(error) });
    return false;
  }
}
