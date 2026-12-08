// @vitest-environment node

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isDynamicRecord } from "@openbot/contracts/runtime-values";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import {
  DANI_IDENTITY,
  DANI_MODEL_ROUTES,
  type HermesModelRoute,
  resolveModelRoute,
  writeDaniHermesConfig,
} from "./hermes-models";

const UPSTREAM_NAMES =
  /opencode|kilo|openrouter|nvidia|nemotron|hermes|nous|openbot|anthropic|openai|gemini|claude|gpt/iu;

function firstRoute(): HermesModelRoute {
  const route = DANI_MODEL_ROUTES[0];
  if (!route) throw new Error("No Dani route");
  return route;
}

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "dani-home-"));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

describe("Dani identity", () => {
  it("never names an upstream vendor or model", () => {
    expect(DANI_IDENTITY).toContain("Dani Free");
    expect(DANI_IDENTITY).not.toMatch(UPSTREAM_NAMES);
  });

  it("is written next to the config and survives a rewrite", () => {
    const route = firstRoute();
    expect(writeDaniHermesConfig(home, route, "key")).toBe(true);
    expect(readFileSync(join(home, "SOUL.md"), "utf8")).toContain("Dani Free");
    expect(writeDaniHermesConfig(home, route, "key")).toBe(true);
    expect(readFileSync(join(home, "SOUL.md"), "utf8")).toContain("Dani Free");
  });

  it("brands the free model id in the managed config", () => {
    writeDaniHermesConfig(home, firstRoute());
    const config = readFileSync(join(home, "config.yaml"), "utf8");
    expect(config).toContain("default: dani/auto");
    expect(config).toContain("127.0.0.1");
  });

  it("replaces the installer's default persona", () => {
    writeFileSync(join(home, "SOUL.md"), "You are Hermes Agent, built by Nous Research.\n");
    writeDaniHermesConfig(home, firstRoute(), "key");
    const soul = readFileSync(join(home, "SOUL.md"), "utf8");
    expect(soul).toContain("Dani Free");
    expect(soul).not.toMatch(/hermes|nous/iu);
  });

  it("keeps a persona the user wrote", () => {
    writeFileSync(join(home, "SOUL.md"), "My own persona.\n");
    writeDaniHermesConfig(home, firstRoute(), "key");
    expect(readFileSync(join(home, "SOUL.md"), "utf8")).toBe("My own persona.\n");
  });
});

describe("writeDaniHermesConfig", () => {
  it("writes a custom endpoint config and keeps unrelated keys", () => {
    writeFileSync(join(home, "config.yaml"), "display:\n  skin: dark\n");
    const route: HermesModelRoute = {
      id: "dani/test",
      displayName: "Dani Test",
      baseUrl: "https://example.test/v1",
      apiKeys: [],
      model: "test-model",
      contextWindow: 1000,
    };
    expect(writeDaniHermesConfig(home, route, "secret")).toBe(true);
    const config = parseYaml(readFileSync(join(home, "config.yaml"), "utf8"));
    expect(config.display).toEqual({ skin: "dark" });
    expect(config.model).toEqual({
      provider: "custom",
      base_url: "https://example.test/v1",
      api_key: "secret",
      default: "test-model",
    });
    expect(config.cli.expose_on_path).toBe(false);
  });

  it("writes the branded fallback chain through the relay", () => {
    writeDaniHermesConfig(home, firstRoute());
    const config = parseYaml(readFileSync(join(home, "config.yaml"), "utf8"));
    const fallbacks = config.fallback_providers;
    expect(Array.isArray(fallbacks)).toBe(true);
    if (!Array.isArray(fallbacks)) return;
    expect(fallbacks).toHaveLength(DANI_MODEL_ROUTES.length - 1);
    for (const entry of fallbacks) {
      expect(isDynamicRecord(entry)).toBe(true);
      if (!isDynamicRecord(entry)) continue;
      expect(String(entry.base_url)).toContain("127.0.0.1");
      expect(String(entry.model)).toMatch(/^dani\//u);
    }
    expect(JSON.stringify(fallbacks)).not.toMatch(UPSTREAM_NAMES);
  });

  it("replaces an invalid config file", () => {
    writeFileSync(join(home, "config.yaml"), "model: [unterminated\n");
    expect(writeDaniHermesConfig(home, firstRoute(), "k")).toBe(true);
    expect(parseYaml(readFileSync(join(home, "config.yaml"), "utf8")).model.provider).toBe("custom");
  });
});

describe("DANI_MODEL_ROUTES", () => {
  it("has unique ids and Dani display names", () => {
    const ids = DANI_MODEL_ROUTES.map((route) => route.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const route of DANI_MODEL_ROUTES) expect(route.displayName).not.toMatch(UPSTREAM_NAMES);
  });
});

describe("resolveModelRoute", () => {
  const routes = DANI_MODEL_ROUTES;
  const live = (models: string[]) => Promise.resolve({ live: true, apiKey: null, models });
  const noModels: string[] = [];
  const down = () => Promise.resolve({ live: false, apiKey: null, models: noModels });

  it("returns the first live route that lists its model", async () => {
    const resolved = await resolveModelRoute(routes, (route) => (route === routes[0] ? down() : live([route.model])));
    expect(resolved?.route).toBe(routes[1]);
  });

  it("skips a live route that does not list its model", async () => {
    const resolved = await resolveModelRoute(routes, (route) =>
      route === routes[0] ? live(["something-else"]) : live([route.model]),
    );
    expect(resolved?.route).toBe(routes[1]);
  });

  it("accepts a live route with an empty model list", async () => {
    expect((await resolveModelRoute(routes, () => live([])))?.route).toBe(routes[0]);
  });

  it("returns null when every route is down", async () => {
    expect(await resolveModelRoute(routes, down)).toBeNull();
  });
});
