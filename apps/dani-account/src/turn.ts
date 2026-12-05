// TURN + STUN server list for remote sessions. STUN alone cannot punch
// through symmetric/CGNAT (mobile LTE), so SignalRoom must hand clients
// time-limited Cloudflare TURN credentials alongside STUN.

export type IceServer = { urls: string[]; username?: string; credential?: string };

export const STUN_SERVERS: IceServer[] = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }];

export interface TurnEnv {
  CF_TURN_KEY_ID?: string;
  CF_TURN_API_TOKEN?: string;
}

const CRED_TTL_MS = 12 * 60 * 60 * 1000;
let cache: { at: number; servers: IceServer[] } | null = null;

export function resetTurnCache(): void {
  cache = null;
}

function extractTurnServers(data: unknown): IceServer[] {
  if (typeof data !== "object" || data === null || !("iceServers" in data)) return [];
  const raw = data.iceServers;
  const items = Array.isArray(raw) ? raw : [raw];
  const out: IceServer[] = [];
  for (const item of items) {
    if (typeof item !== "object" || item === null || !("urls" in item)) continue;
    const urls = item.urls;
    if (!Array.isArray(urls) || !urls.every((u) => typeof u === "string")) continue;
    const server: IceServer = { urls: [...urls] };
    if ("username" in item && typeof item.username === "string") server.username = item.username;
    if ("credential" in item && typeof item.credential === "string") server.credential = item.credential;
    out.push(server);
  }
  return out;
}

export async function iceServers(
  env: TurnEnv,
  fetchImpl: typeof fetch = fetch,
  nowMs: () => number = Date.now,
): Promise<IceServer[]> {
  if (!env.CF_TURN_KEY_ID || !env.CF_TURN_API_TOKEN) return STUN_SERVERS;
  if (cache && nowMs() - cache.at < CRED_TTL_MS) return cache.servers;
  const fallback = cache?.servers ?? STUN_SERVERS;
  try {
    const res = await fetchImpl(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${env.CF_TURN_KEY_ID}/credentials/generate`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${env.CF_TURN_API_TOKEN}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ ttl: 86400 }),
      },
    );
    if (!res.ok) return fallback;
    const turn = extractTurnServers(await res.json());
    if (turn.length === 0) return fallback;
    const servers: IceServer[] = [...STUN_SERVERS, ...turn];
    cache = { at: nowMs(), servers };
    return servers;
  } catch {
    return fallback;
  }
}
