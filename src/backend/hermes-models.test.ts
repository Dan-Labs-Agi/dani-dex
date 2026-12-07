// @vitest-environment node

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DANI_IDENTITY,
  DANI_MODEL_ROUTES,
  type HermesModelRoute,
  resolveModelRoute,
  writeDaniHermesConfig,
} from "./hermes-models";

const UPSTREAM_NAMES = /opencode|kilo|openrouter|nvidia|nemotron|hermes|nous|openbot|anthropic|openai|gemini|claude|gpt/iu;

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
    const route = DANI_MODEL_ROUTES[0] as HermesModelRoute;
    expect(writeDaniHermesConfig(home, route, "key")).toBe(true);
    expect(readFileSync(join(home, "SOUL.md"), "utf8")).toContain("Dani Free");
    expect(writeDaniHermesConfig(home, route, "key")).toBe(true);
    expect(readFileSync(join(home, "SOUL.md"), "utf8")).toContain("Dani Free");
  });

  it("keeps a persona the user wrote", () => {
    writeFileSync(join(home, "SOUL.md"), "My own persona.\n");
    writeDaniHermesConfig(home, DANI_MODEL_ROUTES[0] as HermesModelRoute, "key");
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

  it("replaces an invalid config file", () => {
    writeFileSync(join(home, "config.yaml"), "model: [unterminated\n");
    expect(writeDaniHermesConfig(home, DANI_MODEL_ROUTES[0] as HermesModelRoute, "k")).toBe(true);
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
  const down = () => Promise.resolve({ live: false, apiKey: null, models: [] as string[] });

  it("returns the first live route that lists its model", async () => {
    const resolved = await resolveModelRoute(routes, (route) =>
      route === routes[0] ? down() : live([route.model]),
    );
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
