import type { MemoryEntry } from "@openbot/contracts/ipc";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MemoriesPort } from "../conversation/memories-port";
import { addPendingContext, flushPendingContext, pendingContextCount } from "./pending-context-import";

function makeEntry(text: string): MemoryEntry {
  return {
    id: `m-${text}`,
    text,
    origin: "manual",
    sourceTurnId: null,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  };
}

function makePort(overrides: Partial<MemoriesPort>): MemoriesPort {
  return {
    ownerId: "agent-1",
    ownerLabel: "Agent",
    ownerNoun: "agent",
    limit: null,
    list: async () => [],
    create: async () => {},
    update: async () => {},
    remove: async () => {},
    clear: async () => {},
    subscribe: () => () => {},
    ...overrides,
  };
}

describe("pending context import", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        localStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => void store.set(k, v),
          removeItem: (k: string) => void store.delete(k),
        },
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
    const left = await flushPendingContext(makePort({ list: async () => [makeEntry("Uses Linux")], create }));
    expect(left).toBe(0);
    expect(create).toHaveBeenCalledTimes(1);
    expect(pendingContextCount()).toBe(0);
  });

  it("keeps the ones that failed to save", async () => {
    addPendingContext(["Good", "Bad"]);
    const create = vi.fn(async (t: string) => {
      if (t === "Bad") throw new Error("Offline");
    });
    const left = await flushPendingContext(makePort({ list: async () => [], create }));
    expect(left).toBe(1);
    expect(pendingContextCount()).toBe(1);
  });
});
