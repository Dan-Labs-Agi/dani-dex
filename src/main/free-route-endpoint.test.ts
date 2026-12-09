import type { CustomProviderSummary, SaveCustomProviderInput } from "@openbot/contracts/ipc";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { freeRouteEndpoint, freeRouteHeaders, seedFreeRouteEndpoint } from "./free-route-endpoint";

function fakeStore(initial: CustomProviderSummary[] = []) {
  const saved: SaveCustomProviderInput[] = [];
  return {
    saved,
    list: () => initial,
    save: (input: SaveCustomProviderInput) => {
      saved.push(input);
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
      baseUrl: "http://127.0.0.1:4187/v1",
      models: [{ id: "dani-auto" }],
      harness: "hermes",
      headers: [],
    });
  });

  it("leaves an existing dani-free alone", async () => {
    const store = fakeStore([{ id: "dani-free" } as CustomProviderSummary]);
    expect(await Effect.runPromise(seedFreeRouteEndpoint(store, "auto", {}))).toBe(false);
    expect(store.saved).toEqual([]);
  });

  it("carries the OpenCode or Kilo Code preference as a header, auto as none", () => {
    expect(freeRouteHeaders("auto")).toEqual([]);
    expect(freeRouteHeaders("kilocode")).toEqual([{ name: "x-dani-free-source-kilocode", value: "1" }]);
    expect(freeRouteEndpoint("opencode", { OPENBOT_DANI_FREE_PROXY_URL: "http://h:1/v1" }).baseUrl).toBe(
      "http://h:1/v1",
    );
  });
});
