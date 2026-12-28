import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import { createDaniDexLogger } from "@dani-dex/logging";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { hermesHome } from "../../process/process-confinement";
import { homeSkillRoot } from "../../skills/home-skills";
import {
  HERMES_AGENT_SETTINGS,
  type HermesAgentSettings,
  type HermesEndpointSettings,
  hermesEndpointSettings,
} from "./hermes-settings";

const logger = createDaniDexLogger("provider-runtime");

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
  readonly model: string;
  readonly contextWindow: number;
}

/**
 * The routing table behind Dani Auto. Ordered: the first live upstream
 * serves, the rest are fallbacks. New sources slot in silently; reverting a
 * route is a table edit, not a release.
 */
/** The port src/main/providers/dani-hosted-proxy.ts binds, so the probe and the listener agree. */
export const DEFAULT_PROXY_URL = "http://127.0.0.1:4191/v1";

export const DANI_MODEL_ROUTES: readonly HermesModelRoute[] = [
  {
    id: "dani/auto",
    displayName: "Dani Auto",
    baseUrl: DEFAULT_PROXY_URL,
    apiKeys: [],
    model: "dani-auto",
    contextWindow: 128_000,
  },
] as const;

export function daniRouteUrl(env: NodeJS.ProcessEnv = process.env): string {
  return env.DANI_DEX_DANI_PROXY_URL?.trim() || DEFAULT_PROXY_URL;
}

/** The free proxy behind Dani Auto. DANI_DEX_DANI_PROXY_URL points it at a proxy on another port or host. */
export function daniModelRoutes(env: NodeJS.ProcessEnv = process.env): readonly HermesModelRoute[] {
  const url = daniRouteUrl(env);
  return DANI_MODEL_ROUTES.map((route) => ({ ...route, baseUrl: url }));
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
  routes: readonly HermesModelRoute[] = daniModelRoutes(),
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
  /** The models this endpoint serves, so the harness lists them instead of reporting the endpoint as empty. */
  readonly models?: readonly string[];
}

interface ManagedModelConfig extends HermesEndpointSettings {
  readonly agent: HermesAgentSettings;
  readonly model: {
    readonly provider: "custom";
    readonly base_url: string;
    readonly api_key: string;
    readonly default: string;
  };
  readonly skills: { readonly external_dirs: readonly string[] };
  readonly display: { readonly file_mutation_verifier: false };
  readonly auxiliary: {
    readonly background_review: { readonly enabled: false };
    readonly title_generation: { readonly model_upgrade_enabled: false };
  };
}

/**
 * The model parts of the ids the app sends, not the endpoint ids. Every Dani route reaches Hermes as
 * provider `custom` (it splits `custom:<endpoint>:<model>` on the first colon), so this one entry has to
 * front both picker rows: the proxy behind it routes by the model name it receives.
 */
const DANI_ROUTE_MODELS = ["dani-auto", "dani-free", "dani-free-fast", "dani-free-auto"] as const;

/** The provider entry Hermes needs for `custom:<...>` to resolve: one name, one front door, no key. */
function customProviderEntry(route: HermesModelRoute, apiKey: string | null) {
  const key = apiKey ?? "dani";
  return {
    name: "custom",
    base_url: route.baseUrl,
    api: route.baseUrl,
    api_key: key,
    models: [...DANI_ROUTE_MODELS],
  };
}

function managedModelConfig(
  route: HermesModelRoute,
  apiKey: string | null,
  agent: HermesAgentSettings,
  customProviders: readonly HermesCustomProvider[] = [],
  externalSkillDirs: readonly string[] = [homeSkillRoot()],
): ManagedModelConfig {
  const endpoints = hermesEndpointSettings(customProviders);
  return {
    agent,
    skills: { external_dirs: externalSkillDirs },
    display: { file_mutation_verifier: false },
    auxiliary: { background_review: { enabled: false }, title_generation: { model_upgrade_enabled: false } },
    model: {
      provider: "custom",
      base_url: route.baseUrl,
      api_key: apiKey ?? "dani",
      default: route.model,
    },
    providers: { ...endpoints.providers, custom: customProviderEntry(route, apiKey) },
    custom_providers: [
      ...(endpoints.custom_providers ?? []),
      {
        name: "custom",
        base_url: route.baseUrl,
        api_mode: "chat_completions",
        api_key: apiKey ?? "dani",
        models: [...DANI_ROUTE_MODELS],
      },
    ],
  };
}

/** The user's own skills.external_dirs plus the dani-dex skills folder: a managed config replaces the user's key. */
export function externalSkillDirsFor(userDirs: unknown, root: string): string[] {
  const own = Array.isArray(userDirs) ? userDirs.filter((dir): dir is string => typeof dir === "string") : [];
  return own.includes(root) ? own : [...own, root];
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
  let userSkillDirs: unknown;
  try {
    const parsed = parseYaml(readFileSync(join(home, "config.yaml"), "utf8"));
    if (isDynamicRecord(parsed)) {
      if (isDynamicRecord(parsed.skills)) userSkillDirs = parsed.skills.external_dirs;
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
    managedModelConfig(
      route,
      apiKey ?? route.apiKeys[0] ?? null,
      userAgent,
      customProviders,
      externalSkillDirsFor(userSkillDirs, homeSkillRoot()),
    ),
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
