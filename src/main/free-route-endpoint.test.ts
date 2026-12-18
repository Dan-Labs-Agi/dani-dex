import type { CustomProviderSummary, SaveCustomProviderInput, UpdateCustomProviderInput } from "@openbot/contracts/ipc";
import { migratedFreeRouteModelId } from "@openbot/contracts/ipc";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import {
  freeRouteCloudEndpoint,
  freeRouteEndpoint,
  freeRouteHeaders,
  freeRouteUrl,
  seedFreeRouteEndpoint,
} from "./free-route-endpoint";

function liveStore(initial: CustomProviderSummary[]) {
  let rows = [...initial];
  const store = {
    list: () => rows,
    save: (input: SaveCustomProviderInput) => {
      if (rows.some((row) => row.id === input.id)) return Effect.fail(new Error("duplicate"));
      rows = [
        ...rows,
        {
          id: input.id,
          name: input.name,
          baseUrl: input.baseUrl,
          hasApiKey: false,
          headerNames: input.headers.map((h) => h.name),
          models: input.models,
          ...(input.harness ? { harness: input.harness } : {}),
        },
      ];
      return Effect.succeed(rows);
    },
    update: (input: {
      id: string;
      name: string;
      baseUrl: string;
      models: CustomProviderSummary["models"];
      harness?: CustomProviderSummary["harness"];
    }) => {
      rows = rows.map((row) =>
        row.id === input.id ? { ...row, name: input.name, baseUrl: input.baseUrl, models: input.models } : row,
      );
      return Effect.succeed(rows);
    },
  };
  return store;
}

const OLD_ONE: CustomProviderSummary = {
  id: "dani-free",
  name: "Dani Free Auto",
  baseUrl: "http://127.0.0.1:4187/v1",
  hasApiKey: false,
  headerNames: [],
  models: [{ id: "dani-auto", name: "Dani 1" }],
  harness: "hermes",
};

function summary(over: Partial<CustomProviderSummary> & { id: string }): CustomProviderSummary {
  return { name: over.id, baseUrl: "http://127.0.0.1:4191/v1", hasApiKey: false, models: [], ...over };
}

function fakeStore(initial: CustomProviderSummary[] = []) {
  const saved: (SaveCustomProviderInput | (Omit<UpdateCustomProviderInput, "apiKey"> & { apiKey: string | null }))[] =
    [];
  return {
    saved,
    list: () => initial,
    save: (input: SaveCustomProviderInput) => {
      saved.push(input);
      return Effect.succeed(initial);
    },
    update: (input: UpdateCustomProviderInput) => {
      saved.push({ ...input, apiKey: input.apiKey ?? null });
      return Effect.succeed(initial);
    },
  };
}

describe("free route endpoint", () => {
  it("seeds dani-free once with the single fixed model", async () => {
    const store = fakeStore();
    expect(await Effect.runPromise(seedFreeRouteEndpoint(store, "auto", {}))).toBe(true);
    expect(store.saved[0]).toMatchObject({
      id: "dani-free",
      baseUrl: "http://127.0.0.1:4191/v1",
      models: [{ id: "dani-free-auto" }],
      harness: "hermes",
      headers: [],
    });
  });

  it("moves a saved endpoint left on the old port onto the port the proxy binds", async () => {
    const store = fakeStore([summary({ id: "dani-free", baseUrl: "http://127.0.0.1:4187/v1" })]);
    expect(await Effect.runPromise(seedFreeRouteEndpoint(store, "auto", {}))).toBe(true);
    expect(store.saved.find((entry) => entry.id === "dani-free")).toMatchObject({
      baseUrl: "http://127.0.0.1:4191/v1",
    });
  });

  it("leaves an existing dani-free alone and seeds nothing else", async () => {
    // Dani Two is not offered to a new install any more, so a profile that has Dani One gains nothing.
    const store = fakeStore([summary({ id: "dani-free" })]);
    expect(await Effect.runPromise(seedFreeRouteEndpoint(store, "auto", {}))).toBe(false);
    expect(store.saved).toEqual([]);
  });

  it("seeds nothing when both endpoints exist", async () => {
    const store = fakeStore([summary({ id: "dani-free" }), summary({ id: "dani-free-cloud" })]);
    expect(await Effect.runPromise(seedFreeRouteEndpoint(store, "auto", {}))).toBe(false);
    expect(store.saved).toEqual([]);
  });

  it("seeds one endpoint, on its own id and with its own model id", async () => {
    const store = fakeStore();
    await Effect.runPromise(seedFreeRouteEndpoint(store, "auto", {}));
    const endpointIds = store.saved.map((entry) => entry.id);
    const modelIds = store.saved.flatMap((entry) => entry.models.map((model) => model.id));
    expect(new Set(endpointIds).size).toBe(endpointIds.length);
    expect(new Set(modelIds).size).toBe(modelIds.length);
    expect(endpointIds).toEqual(["dani-free"]);
    expect(modelIds).toEqual(["dani-free-auto"]);
  });

  it("moves a stored cloud model onto its own id and leaves the local one alone", async () => {
    const store = liveStore([
      summary({ id: "dani-free", models: [{ id: "dani-auto", name: "Dani One" }] }),
      summary({ id: "dani-free-cloud", models: [{ id: "dani-auto", name: "Dani Two" }] }),
    ]);
    await Effect.runPromise(seedFreeRouteEndpoint(store, "auto", {}));
    expect(store.list().find((row) => row.id === "dani-free-cloud")?.models).toEqual([
      { id: "dani-auto-cloud", name: "Dani Two" },
    ]);
    expect(store.list().find((row) => row.id === "dani-free")?.models).toEqual([{ id: "dani-auto", name: "Dani One" }]);
  });

  it("Dani Two pins the cloud source with a header and shares the proxy url", () => {
    const cloud = freeRouteCloudEndpoint({});
    expect(cloud.headers).toEqual([{ name: "x-dani-free-source-freeai", value: "1" }]);
    expect(cloud.models).toEqual([{ id: "dani-auto-cloud", name: "Dani Two" }]);
    expect(cloud.baseUrl).toBe(freeRouteEndpoint("auto", {}).baseUrl);
  });

  it("OPENBOT_DANI_PROXY_URL points a fresh login at the lane, the longer name wins", () => {
    expect(freeRouteUrl({ OPENBOT_DANI_PROXY_URL: "http://127.0.0.1:4191/v1" })).toBe("http://127.0.0.1:4191/v1");
    expect(freeRouteUrl({ OPENBOT_DANI_PROXY_URL: "http://a/v1", OPENBOT_DANI_FREE_PROXY_URL: "http://b/v1" })).toBe(
      "http://b/v1",
    );
    expect(freeRouteUrl({})).toBe("http://127.0.0.1:4191/v1");
  });

  it("carries the OpenCode or Kilo Code preference as a header, auto as none", () => {
    expect(freeRouteHeaders("auto")).toEqual([]);
    expect(freeRouteHeaders("kilocode")).toEqual([{ name: "x-dani-free-source-kilocode", value: "1" }]);
    expect(freeRouteEndpoint("opencode", { OPENBOT_DANI_FREE_PROXY_URL: "http://h:1/v1" }).baseUrl).toBe(
      "http://h:1/v1",
    );
  });
  it("keeps both Dani endpoints on the Hermes harness and names no upstream provider or raw model id", () => {
    for (const endpoint of [freeRouteEndpoint("auto", {}), freeRouteCloudEndpoint({})]) {
      expect(endpoint.harness).toBe("hermes");
      expect(endpoint.apiKey).toBeNull();
      const text = JSON.stringify(endpoint.models.map((model) => model.name)) + endpoint.name;
      expect(/freeai|kilo|opencode|mimo|nemotron|hermes/iu.test(text)).toBe(false);
    }
  });

  it("an install seeded with the old Dani One only keeps that row, renamed", async () => {
    const store = liveStore([OLD_ONE]);
    expect(await Effect.runPromise(seedFreeRouteEndpoint(store, "auto", {}))).toBe(true);
    expect(
      store
        .list()
        .map((row) => row.id)
        .sort(),
    ).toEqual(["dani-free"]);
    const names = store
      .list()
      .map((row) => `${row.name}/${row.models[0]?.name}`)
      .sort();
    expect(names).toEqual(["Dani One/Dani One"]);
  });

  it("rewrites a stored agent selection that carries a legacy model id", () => {
    expect(migratedFreeRouteModelId("dani-free-cloud", "dani-free-auto")).toBe("dani-auto-cloud");
    expect(migratedFreeRouteModelId("dani-free-cloud", "dani-auto")).toBe("dani-auto-cloud");
    expect(migratedFreeRouteModelId("dani-free", "dani-auto")).toBe("dani-free-auto");
    expect(migratedFreeRouteModelId("dani-free", "dani-free-auto")).toBeNull();
    expect(migratedFreeRouteModelId("dani-free-cloud", "dani-auto-cloud")).toBeNull();
    expect(migratedFreeRouteModelId("someone-else", "dani-auto")).toBeNull();
  });

  it("running again changes nothing", async () => {
    const store = liveStore([OLD_ONE]);
    await Effect.runPromise(seedFreeRouteEndpoint(store, "auto", {}));
    const after = JSON.stringify(store.list());
    expect(await Effect.runPromise(seedFreeRouteEndpoint(store, "auto", {}))).toBe(false);
    expect(JSON.stringify(store.list())).toBe(after);
  });

  it("keeps a name the user edited", async () => {
    const store = liveStore([{ ...OLD_ONE, name: "My proxy", models: [{ id: "dani-auto", name: "Fast one" }] }]);
    await Effect.runPromise(seedFreeRouteEndpoint(store, "auto", {}));
    const one = store.list().find((row) => row.id === "dani-free");
    expect(one?.name).toBe("My proxy");
    expect(one?.models[0]?.name).toBe("Fast one");
  });

  it("renames models stored under the id dani-free-auto too", async () => {
    const stored = { ...OLD_ONE, models: [{ id: "dani-free-auto", name: "Dani 1" }] };
    const store = liveStore([stored]);
    await Effect.runPromise(seedFreeRouteEndpoint(store, "auto", {}));
    const one = store.list().find((row) => row.id === "dani-free");
    expect(one?.name).toBe("Dani One");
    expect(one?.models).toEqual([{ id: "dani-free-auto", name: "Dani One" }]);
  });
});
