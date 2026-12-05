import { describe, expect, it, beforeEach } from "vitest";
import { iceServers, resetTurnCache, STUN_SERVERS } from "./turn";

const ENV = { CF_TURN_KEY_ID: "key-1", CF_TURN_API_TOKEN: "tok-1" };
const TURN_PAYLOAD = {
  iceServers: {
    urls: ["turn:turn.cloudflare.com:3478?transport=udp", "turn:turn.cloudflare.com:3478?transport=tcp"],
    username: "u1",
    credential: "c1",
  },
};
const okFetch = (payload: unknown = TURN_PAYLOAD) =>
  (async () => new Response(JSON.stringify(payload), { status: 200 })) as typeof fetch;

beforeEach(() => resetTurnCache());

describe("iceServers", () => {
  it("returns STUN only when no TURN secrets are set", async () => {
    expect(await iceServers({})).toEqual(STUN_SERVERS);
    expect(await iceServers({ CF_TURN_KEY_ID: "k" })).toEqual(STUN_SERVERS);
  });

  it("merges Cloudflare TURN credentials after STUN", async () => {
    const servers = await iceServers(ENV, okFetch());
    expect(servers[0]).toEqual(STUN_SERVERS[0]);
    expect(servers[1]).toMatchObject({ username: "u1", credential: "c1" });
    expect((servers[1].urls as string[]).every((u) => u.startsWith("turn:"))).toBe(true);
  });

  it("accepts an array-shaped iceServers payload", async () => {
    const servers = await iceServers(ENV, okFetch({ iceServers: [TURN_PAYLOAD.iceServers] }));
    expect(servers).toHaveLength(2);
    expect(servers[1].username).toBe("u1");
  });

  it("falls back to STUN when the TURN API errors", async () => {
    const fail = (async () => new Response("nope", { status: 500 })) as typeof fetch;
    expect(await iceServers(ENV, fail)).toEqual(STUN_SERVERS);
  });

  it("falls back to STUN when fetch throws", async () => {
    const boom = (async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;
    expect(await iceServers(ENV, boom)).toEqual(STUN_SERVERS);
  });

  it("caches credentials and reuses them within the TTL", async () => {
    let calls = 0;
    const counting = (async () => {
      calls += 1;
      return new Response(JSON.stringify(TURN_PAYLOAD), { status: 200 });
    }) as typeof fetch;
    let t = 1_000;
    const now = () => t;
    await iceServers(ENV, counting, now);
    t += 60_000;
    const second = await iceServers(ENV, counting, now);
    expect(calls).toBe(1);
    expect(second[1].credential).toBe("c1");
  });

  it("serves stale TURN credentials when refresh fails", async () => {
    let t = 1_000;
    const now = () => t;
    await iceServers(ENV, okFetch(), now);
    t += 13 * 60 * 60 * 1000; // past the 12h cache TTL
    const fail = (async () => new Response("down", { status: 502 })) as typeof fetch;
    const servers = await iceServers(ENV, fail, now);
    expect(servers.some((s) => (s.urls as string[])[0]?.startsWith("turn:"))).toBe(true);
  });
});
