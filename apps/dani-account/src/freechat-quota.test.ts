import { describe, expect, it } from "vitest";
import { FREE_CHAT_DAILY_LIMIT, quotaDay, reserveFreeChat, withQuotaHeaders, type QuotaDatabase } from "./freechat-quota";

/** A tiny stand-in for D1 that keeps one counter per account and day. */
function database(): QuotaDatabase & { counts: Map<string, number> } {
  const counts = new Map<string, number>();
  return {
    counts,
    prepare() {
      let values: unknown[] = [];
      return {
        bind(...bound: unknown[]) {
          values = bound;
          return {
            async first<T>(): Promise<T | null> {
              const key = `${String(values[0])}|${String(values[1])}`;
              const used = (counts.get(key) ?? 0) + 1;
              counts.set(key, used);
              return { used } as T;
            },
          };
        },
      };
    },
  };
}

describe("reserveFreeChat", () => {
  it("allows messages up to the cap and counts each one", async () => {
    const db = database();
    expect(await reserveFreeChat(db, "user-1", 3, "2026-12-11")).toEqual({ allowed: true, used: 1, limit: 3 });
    expect(await reserveFreeChat(db, "user-1", 3, "2026-12-11")).toEqual({ allowed: true, used: 2, limit: 3 });
    expect(await reserveFreeChat(db, "user-1", 3, "2026-12-11")).toEqual({ allowed: true, used: 3, limit: 3 });
  });

  it("refuses the message over the cap and keeps counting", async () => {
    const db = database();
    for (let index = 0; index < 3; index += 1) await reserveFreeChat(db, "user-1", 3, "2026-12-11");
    expect(await reserveFreeChat(db, "user-1", 3, "2026-12-11")).toEqual({ allowed: false, used: 4, limit: 3 });
  });

  it("counts each account and each day separately", async () => {
    const db = database();
    for (let index = 0; index < 3; index += 1) await reserveFreeChat(db, "user-1", 3, "2026-12-11");
    expect((await reserveFreeChat(db, "user-2", 3, "2026-12-11")).allowed).toBe(true);
    expect(await reserveFreeChat(db, "user-1", 3, "2026-12-12")).toEqual({ allowed: true, used: 1, limit: 3 });
  });

  it("caps at 300 a day by default", () => {
    expect(FREE_CHAT_DAILY_LIMIT).toBe(300);
  });
});

describe("quotaDay", () => {
  it("turns over at midnight UTC", () => {
    expect(quotaDay(new Date("2026-12-11T23:59:59Z"))).toBe("2026-12-11");
    expect(quotaDay(new Date("2026-12-12T00:00:01Z"))).toBe("2026-12-12");
  });
});

describe("withQuotaHeaders", () => {
  it("carries the count on a normal answer", async () => {
    const response = withQuotaHeaders(
      new Response(JSON.stringify({ text: "ok", model: "dani-free" }), { headers: { "content-type": "application/json" } }),
      { allowed: true, used: 12, limit: 300 },
    );
    expect(response.headers.get("x-free-chat-limit")).toBe("300");
    expect(response.headers.get("x-free-chat-used")).toBe("12");
    expect(response.headers.get("x-free-chat-remaining")).toBe("288");
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(await response.json()).toEqual({ text: "ok", model: "dani-free" });
  });

  it("never shows a negative remainder once the cap is passed", async () => {
    const response = withQuotaHeaders(new Response(null, { status: 429 }), { allowed: false, used: 301, limit: 300 });
    expect(response.status).toBe(429);
    expect(response.headers.get("x-free-chat-remaining")).toBe("0");
  });
});
