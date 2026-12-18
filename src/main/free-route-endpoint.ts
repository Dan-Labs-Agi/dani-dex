import type { CustomProviderSummary, SaveCustomProviderInput, UpdateCustomProviderInput } from "@openbot/contracts/ipc";
import { Effect } from "effect";

const FREE_ROUTE_ENDPOINT_ID = "dani-free";
const FREE_ROUTE_MODEL_ID = "dani-free-auto";
/** Dani Two answers under its own id: a model id identifies one model, so the two routes never share one. */
const FREE_ROUTE_CLOUD_MODEL_ID = "dani-auto-cloud";
/** The cloud endpoint is "Dani Two": the keyed cloud API. The first endpoint, "Dani One", is the local proxy. */
const FREE_ROUTE_CLOUD_ENDPOINT_ID = "dani-free-cloud";
const FREE_ROUTE_SOURCES = ["auto", "opencode", "kilocode", "freeai"] as const;
export type FreeRouteSource = (typeof FREE_ROUTE_SOURCES)[number];
/** The summary shows header names, not values, so the choice is carried by the name: x-dani-free-source-opencode. */
const FREE_ROUTE_SOURCE_HEADER_PREFIX = "x-dani-free-source-";

/** The port src/main/providers/dani-hosted-proxy.ts binds: the endpoint and the listener are one address. */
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

interface PrunableStore extends EndpointSaver {
  remove?(id: string): Effect.Effect<CustomProviderSummary[], unknown>;
}

/** Whether an entry is still exactly what this app seeded for Dani Two, and so still ours to remove. */
function isSeededCloudEndpoint(entry: CustomProviderSummary, env: NodeJS.ProcessEnv): boolean {
  const seeded = freeRouteCloudEndpoint(env);
  const model = entry.models[0];
  return (
    entry.name === seeded.name &&
    entry.baseUrl === seeded.baseUrl &&
    entry.models.length === 1 &&
    model?.id === FREE_ROUTE_CLOUD_MODEL_ID &&
    model?.name === seeded.models[0]?.name
  );
}

/**
 * Removes the Dani Two endpoint once nothing uses it.
 *
 * The entry is ours, not the person's, and left alone it would keep offering Model 2 for ever. It goes only when no
 * agent references dani-auto-cloud and it still looks exactly as seeded, so an edited entry, a user-made one, or one an
 * agent is on is never touched.
 */
export function pruneUnusedCloudEndpoint(
  store: PrunableStore,
  usesCloud: () => boolean,
  env: NodeJS.ProcessEnv = process.env,
): Effect.Effect<{ removed: boolean; name: string | null }, { readonly cause: unknown }> {
  const remove = store.remove?.bind(store);
  return Effect.suspend(() => {
    const entry = store.list().find((row) => row.id === FREE_ROUTE_CLOUD_ENDPOINT_ID);
    if (!entry || !remove || usesCloud() || !isSeededCloudEndpoint(entry, env))
      return Effect.succeed<{ removed: boolean; name: string | null }>({ removed: false, name: null });
    return remove(FREE_ROUTE_CLOUD_ENDPOINT_ID).pipe(
      Effect.as<{ removed: boolean; name: string | null }>({ removed: true, name: entry.name }),
    );
  }).pipe(Effect.mapError((cause) => ({ cause })));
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
function migrateFreeRouteNames(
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
 * Seeds the free route endpoint that is missing, then renames old default names. An entry the user edited or
 * removed-and-readded is left alone.
 *
 * Dani Two is no longer seeded. It was a second choice on the same proxy, and it is not offered to a new agent. An
 * install that already has the endpoint keeps it, and an agent already on dani-auto-cloud keeps dialling it, so nothing
 * is moved off that model.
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
  return Effect.gen(function* () {
    const seeded = yield* local;
    const renamed = yield* migrateFreeRouteNames(store, env);
    return seeded || renamed;
  }).pipe(Effect.mapError((cause) => ({ cause })));
}
