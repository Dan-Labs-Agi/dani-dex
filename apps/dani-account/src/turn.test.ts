import { beforeEach, describe, expect, it } from "vitest";
import { iceServers, resetTurnCache, STATIC_TURN_URLS, STUN_SERVERS } from "./turn";

const ENV = { CF_TURN_KEY_ID: "key-1", CF_TURN_API_TOKEN: "tok-1" };
const TURN_PAYLOAD = {
  iceServers: {
    urls: ["turn:turn.cloudflare.com:3478?transport=udp", "turn:turn.cloudflare.com:3478?transport=tcp"],
    username: "u1",
    credential: "c1",
  },
};
const okFetch =
  (payload: unknown = TURN_PAYLOAD): typeof fetch =>
  async () =>
    new Response(JSON.stringify(payload), { status: 200 });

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
    expect(servers[1].urls.every((u) => u.startsWith("turn:"))).toBe(true);
  });

  it("accepts an array-shaped iceServers payload", async () => {
    const servers = await iceServers(ENV, okFetch({ iceServers: [TURN_PAYLOAD.iceServers] }));
    expect(servers).toHaveLength(2);
    expect(servers[1].username).toBe("u1");
  });

  it("falls back to STUN when the TURN API errors", async () => {
    const fail: typeof fetch = async () => new Response("nope", { status: 500 });
    expect(await iceServers(ENV, fail)).toEqual(STUN_SERVERS);
  });

  it("falls back to STUN when fetch throws", async () => {
    const boom: typeof fetch = async () => {
      throw new Error("network down");
    };
    expect(await iceServers(ENV, boom)).toEqual(STUN_SERVERS);
  });

  it("caches credentials and reuses them within the TTL", async () => {
    let calls = 0;
    const counting: typeof fetch = async () => {
      calls += 1;
      return new Response(JSON.stringify(TURN_PAYLOAD), { status: 200 });
    };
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
    const fail: typeof fetch = async () => new Response("down", { status: 502 });
    const servers = await iceServers(ENV, fail, now);
    expect(servers.some((s) => s.urls[0]?.startsWith("turn:"))).toBe(true);
  });

  it("hands out fixed-credential TURN when Cloudflare TURN is not configured", async () => {
    const servers = await iceServers({ TURN_STATIC_USERNAME: "su", TURN_STATIC_CREDENTIAL: "sc" });
    expect(servers).toEqual([...STUN_SERVERS, { urls: STATIC_TURN_URLS, username: "su", credential: "sc" }]);
  });

  it("returns STUN only when the fixed credential is half set", async () => {
    expect(await iceServers({ TURN_STATIC_USERNAME: "su" })).toEqual(STUN_SERVERS);
  });
});
