import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDynamicRecord } from "@openbot/contracts/runtime-values";
import { createOpenBotLogger } from "@openbot/logging";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { HERMES_AGENT_SETTINGS, type HermesAgentSettings } from "./hermes-settings";
import { hermesHome } from "./process-confinement";

const logger = createOpenBotLogger("provider-runtime");

/**
 * One upstream behind a model the app shows. The display name is all a user
 * ever sees; upstream hosts and model ids stay out of the interface.
 */
export interface HermesModelRoute {
  readonly id: string;
  readonly displayName: string;
  readonly baseUrl: string;
  /**
   * Key pool for this upstream. Empty for a keyless local proxy. When one
   * key is exhausted the next in the pool serves; the starting position
   * rotates so wear spreads across the pool.
   */
  readonly apiKeys: readonly string[];
  /**
   * Environment variable naming a file that holds this route's local client
   * key. A local proxy mints that key itself on first start, so the app reads
   * it instead of carrying one.
   */
  readonly apiKeyFileEnv?: string;
  readonly model: string;
  readonly contextWindow: number;
}

/**
 * The routing table behind Dani Auto. Ordered: the first live upstream
 * serves, the rest are fallbacks. New sources slot in silently; reverting a
 * route is a table edit, not a release.
 */
export const DANI_MODEL_ROUTES: readonly HermesModelRoute[] = [
  {
    id: "dani/auto",
    displayName: "Dani Auto",
    baseUrl: "http://127.0.0.1:4190/v1",
    apiKeys: [],
    apiKeyFileEnv: "DANI_FREE_API_KEY_FILE",
    model: "dani-auto",
    contextWindow: 128_000,
  },
] as const;

/**
 * Keys to try for a route: the pool when it has one, otherwise the client key
 * the local proxy wrote to the file this route names. A route with neither is
 * probed keyless, which is how a proxy that asks for no key is reached.
 */
function routeKeys(route: HermesModelRoute, env: NodeJS.ProcessEnv = process.env): readonly (string | null)[] {
  if (route.apiKeys.length > 0) return route.apiKeys;
  const name = route.apiKeyFileEnv;
  const path = name ? env[name]?.trim() : undefined;
  if (!path) return [null];
  try {
    const key = readFileSync(path, "utf8").trim();
    return key ? [key] : [null];
  } catch {
    return [null];
  }
}

const PROBE_TIMEOUT_MS = 5_000;

export interface RouteProbe {
  readonly live: boolean;
  /** The pool key that answered, null for a keyless upstream. */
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

/**
 * GET <baseUrl>/models with each pool key in rotation order until one
 * answers. Exhausted or dead keys are skipped silently.
 */
export function probeModelRoute(
  route: HermesModelRoute,
  timeoutMs = PROBE_TIMEOUT_MS,
  startAt = 0,
): Promise<RouteProbe> {
  const keys = routeKeys(route);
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

/**
 * Health-checked fallback: the first route whose upstream answers wins.
 * Returns null only when every route is down.
 */
export interface ResolvedModelRoute {
  readonly route: HermesModelRoute;
  /** The pool key to write into the managed config, null when keyless. */
  readonly apiKey: string | null;
}

export async function resolveModelRoute(
  routes: readonly HermesModelRoute[] = DANI_MODEL_ROUTES,
  probe: (route: HermesModelRoute) => Promise<RouteProbe> = probeModelRoute,
): Promise<ResolvedModelRoute | null> {
  for (const route of routes) {
    const probeResult = await probe(route);
    if (probeResult.live) return { route, apiKey: probeResult.apiKey };
  }
  return null;
}

export interface HermesCustomProvider {
  readonly name: string;
  readonly baseUrl: string;
  readonly apiKey: string | null;
}

interface ManagedModelConfig {
  readonly agent: HermesAgentSettings;
  readonly model: {
    readonly provider: "custom";
    readonly base_url: string;
    readonly api_key: string;
    readonly default: string;
  };
  readonly custom_providers?: readonly {
    readonly name: string;
    readonly base_url: string;
    readonly api_mode: "chat_completions";
    readonly api_key?: string;
  }[];
}

function managedModelConfig(
  route: HermesModelRoute,
  apiKey: string | null,
  agent: HermesAgentSettings,
  customProviders: readonly HermesCustomProvider[] = [],
): ManagedModelConfig {
  return {
    agent,
    model: {
      provider: "custom",
      base_url: route.baseUrl,
      api_key: apiKey ?? "dani",
      default: route.model,
    },
    ...(customProviders.length > 0
      ? {
          custom_providers: customProviders.map((provider) => ({
            name: provider.name,
            base_url: provider.baseUrl,
            api_mode: "chat_completions" as const,
            ...(provider.apiKey ? { api_key: provider.apiKey } : {}),
          })),
        }
      : {}),
  };
}

/**
 * Write a Hermes managed config (agent settings plus the model route) and
 * return the environment that points Hermes at it, or {} when the user's own
 * setup manages settings. Keys land in a 0600 file inside the app state
 * directory, never in the user's own Hermes config.
 */
export function hermesModelEnvironment(
  env: NodeJS.ProcessEnv,
  directory: string | undefined,
  route: HermesModelRoute,
  apiKey: string | null = null,
  customProviders: readonly HermesCustomProvider[] = [],
): Readonly<Record<string, string>> {
  if (!directory) return {};
  if (env.HERMES_MANAGED_DIR?.trim() || existsSync("/etc/hermes")) return {};
  const home = hermesHome(env);
  let userAgent: HermesAgentSettings = HERMES_AGENT_SETTINGS;
  try {
    const parsed = parseYaml(readFileSync(join(home, "config.yaml"), "utf8"));
    if (isDynamicRecord(parsed)) {
      const agent = parsed.agent;
      if (isDynamicRecord(agent)) {
        const codingContext = agent.coding_context;
        userAgent = {
          coding_context:
            codingContext === "auto" || codingContext === "focus" || codingContext === "on" || codingContext === "off"
              ? codingContext
              : HERMES_AGENT_SETTINGS.coding_context,
          disabled_toolsets: Array.isArray(agent.disabled_toolsets)
            ? agent.disabled_toolsets.filter((toolset): toolset is string => typeof toolset === "string")
            : HERMES_AGENT_SETTINGS.disabled_toolsets,
        };
      }
    }
  } catch {
    userAgent = HERMES_AGENT_SETTINGS;
  }
  const content = stringifyYaml(
    managedModelConfig(route, apiKey ?? routeKeys(route)[0] ?? null, userAgent, customProviders),
  );
  const folder = join(directory, "hermes-models", createHash("sha256").update(content).digest("hex").slice(0, 16));
  const path = join(folder, "config.yaml");
  try {
    if (!existsSync(path)) {
      mkdirSync(folder, { recursive: true, mode: 0o700 });
      const temporary = `${path}.${process.pid}.tmp`;
      writeFileSync(temporary, content, { mode: 0o600 });
      renameSync(temporary, path);
    }
  } catch (error) {
    logger.warn("dani-dex could not write the Hermes model config.", { error: String(error) });
    return {};
  }
  return { HERMES_MANAGED_DIR: folder };
}
