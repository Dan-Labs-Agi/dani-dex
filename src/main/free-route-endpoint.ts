import type { CustomProviderSummary, SaveCustomProviderInput } from "@openbot/contracts/ipc";
import { Effect } from "effect";

export const FREE_ROUTE_ENDPOINT_ID = "dani-free";
export const FREE_ROUTE_MODEL_ID = "dani-auto";
export const FREE_ROUTE_SOURCES = ["auto", "opencode", "kilocode"] as const;
export type FreeRouteSource = (typeof FREE_ROUTE_SOURCES)[number];
/** The summary shows header names, not values, so the choice is carried by the name: x-dani-free-source-opencode. */
export const FREE_ROUTE_SOURCE_HEADER_PREFIX = "x-dani-free-source-";

const DEFAULT_FREE_ROUTE_URL = "http://127.0.0.1:4187/v1";

export function freeRouteUrl(env: NodeJS.ProcessEnv = process.env): string {
  return env.OPENBOT_DANI_FREE_PROXY_URL?.trim() || DEFAULT_FREE_ROUTE_URL;
}

/** Auto sends nothing: the proxy tries OpenCode first and falls back to Kilo Code. Otherwise the pick rides in a header name. */
export function freeRouteHeaders(source: FreeRouteSource): SaveCustomProviderInput["headers"] {
  return source === "auto" ? [] : [{ name: `${FREE_ROUTE_SOURCE_HEADER_PREFIX}${source}`, value: "1" }];
}

export function freeRouteEndpoint(
  source: FreeRouteSource,
  env: NodeJS.ProcessEnv = process.env,
): SaveCustomProviderInput {
  return {
    id: FREE_ROUTE_ENDPOINT_ID,
    name: "Dani Free Auto",
    baseUrl: freeRouteUrl(env),
    apiKey: null,
    models: [{ id: FREE_ROUTE_MODEL_ID, name: "Dani Free Auto" }],
    headers: freeRouteHeaders(source),
    harness: "hermes",
  };
}

interface EndpointSaver {
  list(): CustomProviderSummary[];
  save(input: SaveCustomProviderInput): Effect.Effect<CustomProviderSummary[], unknown>;
}

/** Seeds the free route endpoint once. A user-edited or removed-and-readded entry with the same id is left alone. */
export function seedFreeRouteEndpoint(
  store: EndpointSaver,
  source: FreeRouteSource = "auto",
  env: NodeJS.ProcessEnv = process.env,
): Effect.Effect<boolean, { readonly cause: unknown }> {
  if (store.list().some((entry) => entry.id === FREE_ROUTE_ENDPOINT_ID)) return Effect.succeed(false);
  return store.save(freeRouteEndpoint(source, env)).pipe(
    Effect.as(true),
    Effect.mapError((cause) => ({ cause }) as { readonly cause: unknown }),
  );
}
