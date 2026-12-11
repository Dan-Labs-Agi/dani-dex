import type { CustomProviderSummary, SaveCustomProviderInput, UpdateCustomProviderInput } from "@openbot/contracts/ipc";
import { Effect } from "effect";
import { createOpenBotLogger } from "@openbot/logging";

const logger = createOpenBotLogger("provider-runtime");

export const FREE_ROUTE_ENDPOINT_ID = "dani-free";
export const FREE_ROUTE_MODEL_ID = "dani-free-auto";
/** Dani Two answers under its own id: a model id identifies one model, so the two routes never share one. */
export const FREE_ROUTE_CLOUD_MODEL_ID = "dani-auto-cloud";
/** The cloud endpoint is "Dani Two": the keyed cloud API. The first endpoint, "Dani One", is the local proxy. */
export const FREE_ROUTE_CLOUD_ENDPOINT_ID = "dani-free-cloud";
export const FREE_ROUTE_SOURCES = ["auto", "opencode", "kilocode", "freeai"] as const;
export type FreeRouteSource = (typeof FREE_ROUTE_SOURCES)[number];
/** The summary shows header names, not values, so the choice is carried by the name: x-dani-free-source-opencode. */
export const FREE_ROUTE_SOURCE_HEADER_PREFIX = "x-dani-free-source-";

/** The port src/main/dani-hosted-proxy.ts binds: the endpoint and the listener are one address. */
const DEFAULT_FREE_ROUTE_URL = "http://127.0.0.1:4191/v1";
/** Dani Two is the cloud pool: the keyed freeai accounts live behind the gateway, never on this machine. */
const DEFAULT_FREE_ROUTE_CLOUD_URL = "https://auth.dani.danlab.dev/v1/free-pool";

export function freeRouteUrl(env: NodeJS.ProcessEnv = process.env): string {
  // OPENBOT_DANI_PROXY_URL is the one the test client and the lane set; the longer name still wins when both are set.
  return env.OPENBOT_DANI_FREE_PROXY_URL?.trim() || env.OPENBOT_DANI_PROXY_URL?.trim() || DEFAULT_FREE_ROUTE_URL;
}

/** Auto sends nothing: the proxy tries OpenCode first and falls back to Kilo Code. Otherwise the pick rides in a header name. */
export function freeRouteCloudUrl(env: NodeJS.ProcessEnv = process.env): string {
  return env.OPENBOT_DANI_FREE_CLOUD_URL?.trim() || DEFAULT_FREE_ROUTE_CLOUD_URL;
}

export function freeRouteHeaders(source: FreeRouteSource): SaveCustomProviderInput["headers"] {
  return source === "auto" ? [] : [{ name: `${FREE_ROUTE_SOURCE_HEADER_PREFIX}${source}`, value: "1" }];
}

export function freeRouteEndpoint(
  source: FreeRouteSource,
  env: NodeJS.ProcessEnv = process.env,
): SaveCustomProviderInput {
  return {
    id: FREE_ROUTE_ENDPOINT_ID,
    name: "Dani One",
    baseUrl: freeRouteUrl(env),
    apiKey: null,
    models: [{ id: FREE_ROUTE_MODEL_ID, name: "Dani One" }],
    headers: freeRouteHeaders(source),
    harness: "hermes",
  };
}

/** Dani Two: the same proxy, asked to prefer the keyed cloud API. It still falls back to the local sources if every key is down. */
export function freeRouteCloudEndpoint(env: NodeJS.ProcessEnv = process.env): SaveCustomProviderInput {
  return {
    ...freeRouteEndpoint("freeai", env),
    id: FREE_ROUTE_CLOUD_ENDPOINT_ID,
    name: "Dani Two",
    // One front door: Dani Two goes to the proxy too, and the source header asks it for the cloud pool.
    baseUrl: freeRouteUrl(env),
    models: [{ id: FREE_ROUTE_CLOUD_MODEL_ID, name: "Dani Two" }],
  };
}

interface EndpointSaver {
  list(): CustomProviderSummary[];
  save(input: SaveCustomProviderInput): Effect.Effect<CustomProviderSummary[], unknown>;
  update?(input: UpdateCustomProviderInput): Effect.Effect<CustomProviderSummary[], unknown>;
}

/** The names earlier builds stored. An entry still carrying one of these has never been edited by the user. */
const OLD_ENDPOINT_NAMES: ReadonlySet<string> = new Set(["Dani Free Auto", "Dani Proxy"]);
/** Real profiles hold the model under either id. */
const FREE_ROUTE_MODEL_IDS: ReadonlySet<string> = new Set([
  "dani-auto",
  FREE_ROUTE_MODEL_ID,
  FREE_ROUTE_CLOUD_MODEL_ID,
]);

function oldModelName(endpointId: string) {
  return endpointId === FREE_ROUTE_CLOUD_ENDPOINT_ID ? "Dani 2" : "Dani 1";
}

function newModelName(endpointId: string) {
  return endpointId === FREE_ROUTE_CLOUD_ENDPOINT_ID ? "Dani Two" : "Dani One";
}

/**
 * Renames stored Dani entries that still carry an earlier default name. A name or model name the user changed is left
 * alone. Address, key and headers are not sent, so the store keeps them. Safe to run on every start.
 */
export function migrateFreeRouteNames(
  store: EndpointSaver,
  env: NodeJS.ProcessEnv = process.env,
): Effect.Effect<boolean, unknown> {
  const update = store.update?.bind(store);
  if (!update) return Effect.succeed(false);
  return Effect.gen(function* () {
    let changed = false;
    for (const entryId of [FREE_ROUTE_ENDPOINT_ID, FREE_ROUTE_CLOUD_ENDPOINT_ID]) {
      const entry = store.list().find((item) => item.id === entryId);
      if (!entry) continue;
      const renameEndpoint = OLD_ENDPOINT_NAMES.has(entry.name);
      const models = entry.models.map((model) => {
        const legacy = FREE_ROUTE_MODEL_IDS.has(model.id);
        // The cloud route gets its own id; the local route keeps the one it has always served.
        const id = legacy && entryId === FREE_ROUTE_CLOUD_ENDPOINT_ID ? FREE_ROUTE_CLOUD_MODEL_ID : model.id;
        const name = legacy && model.name === oldModelName(entryId) ? newModelName(entryId) : model.name;
        return { ...model, id, name };
      });
      const renameModel = models.some(
        (model, index) => model.name !== entry.models[index]?.name || model.id !== entry.models[index]?.id,
      );
      // The saved address is what a turn actually dials, so an entry left on an old port keeps dialing a dead
      // one however correct the managed config is. Both Dani endpoints front the same loopback proxy.
      const baseUrl = freeRouteUrl(env);
      const rebase = entry.baseUrl !== baseUrl;
      if (!renameEndpoint && !renameModel && !rebase) continue;
      logger.info("Moving a Dani endpoint to the address the proxy answers on.", {
        id: entryId,
        from: entry.baseUrl,
        to: baseUrl,
      });
      yield* update({
        id: entryId,
        name: renameEndpoint ? newModelName(entryId) : entry.name,
        baseUrl,
        models,
        ...(entry.harness ? { harness: entry.harness } : {}),
      });
      changed = true;
    }
    return changed;
  });
}

/**
 * Seeds the free route endpoints that are missing, then renames old default names. Each id is checked on its own, so a
 * profile that only has Dani One gains Dani Two. An entry the user edited or removed-and-readded is left alone.
 */
export function seedFreeRouteEndpoint(
  store: EndpointSaver,
  source: FreeRouteSource = "auto",
  env: NodeJS.ProcessEnv = process.env,
): Effect.Effect<boolean, { readonly cause: unknown }> {
  const has = (id: string) => store.list().some((entry) => entry.id === id);
  const local = has(FREE_ROUTE_ENDPOINT_ID)
    ? Effect.succeed(false)
    : store.save(freeRouteEndpoint(source, env)).pipe(Effect.as(true));
  const cloud = has(FREE_ROUTE_CLOUD_ENDPOINT_ID)
    ? Effect.succeed(false)
    : store.save(freeRouteCloudEndpoint(env)).pipe(Effect.as(true));
  return Effect.gen(function* () {
    const a = yield* local;
    const b = yield* cloud;
    const c = yield* migrateFreeRouteNames(store, env);
    return a || b || c;
  }).pipe(Effect.mapError((cause) => ({ cause }) as { readonly cause: unknown }));
}
