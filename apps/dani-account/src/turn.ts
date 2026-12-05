// TURN + STUN server list for remote sessions. STUN alone cannot punch
// through symmetric/CGNAT (mobile LTE), so SignalRoom must hand clients
// time-limited Cloudflare TURN credentials alongside STUN.

export type IceServer = { urls: string[]; username?: string; credential?: string };

export const STUN_SERVERS: IceServer[] = [
  { urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] },
];

export interface TurnEnv {
  CF_TURN_KEY_ID?: string;
  CF_TURN_API_TOKEN?: string;
}

const CRED_TTL_MS = 12 * 60 * 60 * 1000;
let cache: { at: number; servers: IceServer[] } | null = null;

export function resetTurnCache(): void {
  cache = null;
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
    const data = (await res.json()) as { iceServers?: unknown };
    const raw = Array.isArray(data?.iceServers) ? data.iceServers : data?.iceServers ? [data.iceServers] : [];
    const turn = raw.filter(
      (s): s is { urls: string[]; username?: string; credential?: string } =>
        !!s && typeof s === "object" && Array.isArray((s as { urls?: unknown }).urls),
    );
    if (turn.length === 0) return fallback;
    const servers: IceServer[] = [...STUN_SERVERS, ...turn.map((s) => ({ ...s, urls: [...s.urls] }))];
    cache = { at: nowMs(), servers };
    return servers;
  } catch {
    return fallback;
  }
}
