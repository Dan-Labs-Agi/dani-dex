import type { SaveCustomProviderInput } from "@openbot/contracts/ipc";
import { FREE_ROUTE_CLOUD_ENDPOINT_ID, FREE_ROUTE_CLOUD_MODEL_ID } from "./free-route-endpoint";

/**
 * Model 2 served from the cloud, not from the local proxy.
 *
 * The local proxy would have to hold the pool keys on the user's machine, and a key
 * in a download is a public key. So Model 2 points at the account Worker instead:
 * the pool's keys are Worker secrets, and the app sends the session token it already
 * has as the endpoint's apiKey.
 *
 * The ids are the ones the picker already keys Model 2 on, so nothing else changes.
 */
export const FREE_POOL_ENDPOINT_ID = FREE_ROUTE_CLOUD_ENDPOINT_ID;
export const FREE_POOL_MODEL_ID = FREE_ROUTE_CLOUD_MODEL_ID;
/** What the picker calls the row when it reads the endpoint's own name. */
export const FREE_POOL_NAME = "Model 2";
const DEFAULT_FREE_POOL_URL = "https://auth.dani.danlab.dev/v1/free-pool";

export function freePoolUrl(env: NodeJS.ProcessEnv = process.env): string {
  return env.OPENBOT_DANI_FREE_POOL_URL?.trim() || DEFAULT_FREE_POOL_URL;
}

/** Model 2's endpoint: one URL, the session token as the key, one model id. */
export function freePoolEndpoint(
  sessionToken: string | null,
  env: NodeJS.ProcessEnv = process.env,
): SaveCustomProviderInput {
  return {
    id: FREE_POOL_ENDPOINT_ID,
    name: FREE_POOL_NAME,
    baseUrl: freePoolUrl(env),
    apiKey: sessionToken,
    models: [{ id: FREE_POOL_MODEL_ID, name: FREE_POOL_NAME }],
    headers: [],
    harness: "hermes",
  };
}
