import { beforeEach, describe, expect, it, vi } from "vitest";
import { addPendingContext, flushPendingContext, pendingContextCount } from "./pending-context-import";

describe("pending context import", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
    });
  });

  it("holds texts once and counts them", () => {
    addPendingContext(["Uses Linux", "Uses Linux", "Builds Dani"]);
    expect(pendingContextCount()).toBe(2);
  });

  it("saves held texts to the first agent, skips ones it has, and clears them", async () => {
    addPendingContext(["Uses Linux", "Builds Dani"]);
    const create = vi.fn(async (_text: string) => {});
    const left = await flushPendingContext({ list: async () => [{ text: "Uses Linux" }], create } as never);
    expect(left).toBe(0);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith("Builds Dani");
    expect(pendingContextCount()).toBe(0);
  });

  it("keeps the ones that failed to save", async () => {
    addPendingContext(["Good", "Bad"]);
    const create = vi.fn(async (t: string) => {
      if (t === "Bad") throw new Error("Offline");
    });
    const left = await flushPendingContext({ list: async () => [], create } as never);
    expect(left).toBe(1);
    expect(pendingContextCount()).toBe(1);
  });
});
