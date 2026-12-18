import type { CustomProviderSummary } from "@openbot/contracts/ipc";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { freeRouteCloudEndpoint, pruneUnusedCloudEndpoint } from "./free-route-endpoint";

function cloudSummary(over: Partial<CustomProviderSummary> = {}): CustomProviderSummary {
  const seeded = freeRouteCloudEndpoint({});
  return {
    id: seeded.id,
    name: seeded.name,
    baseUrl: seeded.baseUrl,
    hasApiKey: false,
    models: seeded.models,
    harness: "hermes",
    ...over,
  };
}

function storeWith(rows: CustomProviderSummary[]) {
  let current = [...rows];
  const removed: string[] = [];
  return {
    list: () => current,
    save: () => Effect.succeed(current),
    remove: (id: string) => {
      removed.push(id);
      current = current.filter((row) => row.id !== id);
      return Effect.succeed(current);
    },
    removed,
  };
}

describe("the Dani Two endpoint once nothing uses it", () => {
  it("is removed, so Model 2 stops being offered", async () => {
    const store = storeWith([cloudSummary()]);
    const result = await Effect.runPromise(pruneUnusedCloudEndpoint(store, () => false, {}));
    expect(result).toEqual({ removed: true, name: "Dani Two" });
    expect(store.removed).toEqual(["dani-free-cloud"]);
  });

  it("stays while an agent is on dani-auto-cloud", async () => {
    const store = storeWith([cloudSummary()]);
    const result = await Effect.runPromise(pruneUnusedCloudEndpoint(store, () => true, {}));
    expect(result.removed).toBe(false);
    expect(store.removed).toEqual([]);
  });

  it("stays when the person edited it, because then it is theirs", async () => {
    const store = storeWith([cloudSummary({ name: "My cloud pool" })]);
    const result = await Effect.runPromise(pruneUnusedCloudEndpoint(store, () => false, {}));
    expect(result.removed).toBe(false);
    expect(store.removed).toEqual([]);
  });

  it("leaves an endpoint this app did not seed alone", async () => {
    const store = storeWith([cloudSummary({ id: "someone-else", name: "Dani Two" })]);
    const result = await Effect.runPromise(pruneUnusedCloudEndpoint(store, () => false, {}));
    expect(result.removed).toBe(false);
    expect(store.removed).toEqual([]);
  });
});
