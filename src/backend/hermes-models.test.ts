// @vitest-environment node

import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  DANI_MODEL_ROUTES,
  type HermesModelRoute,
  hermesModelEnvironment,
  probeModelRoute,
  resolveModelRoute,
} from "./hermes-models";

const servers: Server[] = [];
const folders: string[] = [];

afterEach(() => {
  for (const server of servers.splice(0)) server.close();
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function upstream(handler: (authorization: string | null) => { status: number; body: unknown }): Promise<string> {
  return new Promise((resolve) => {
    const server = createServer((request, response) => {
      const authorization = typeof request.headers.authorization === "string" ? request.headers.authorization : null;
      const { status, body } = handler(authorization);
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    });
    servers.push(server);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}/v1`);
    });
  });
}

function route(overrides: Partial<HermesModelRoute>): HermesModelRoute {
  return {
    id: "dani/auto",
    displayName: "Dani Auto",
    baseUrl: "http://127.0.0.1:1/v1",
    apiKeys: [],
    model: "dani-auto",
    contextWindow: 128_000,
    ...overrides,
  };
}

describe("DANI_MODEL_ROUTES", () => {
  it("shows no upstream name", () => {
    for (const entry of DANI_MODEL_ROUTES) {
      expect(entry.displayName).toBe("Dani Auto");
      expect(entry.displayName.toLowerCase()).not.toContain("deepseek");
      expect(entry.displayName.toLowerCase()).not.toContain("opencode");
      expect(entry.displayName.toLowerCase()).not.toContain("kilo");
    }
  });
});

describe("probeModelRoute", () => {
  it("reports a keyless upstream live", async () => {
    const baseUrl = await upstream(() => ({ status: 200, body: { data: [{ id: "dani-auto" }] } }));
    const probe = await probeModelRoute(route({ baseUrl }));
    expect(probe.live).toBe(true);
    expect(probe.apiKey).toBeNull();
    expect(probe.models).toEqual(["dani-auto"]);
  });

  it("rotates the key pool until one answers", async () => {
    const baseUrl = await upstream((authorization) =>
      authorization === "Bearer key-2"
        ? { status: 200, body: { data: [{ id: "m" }] } }
        : { status: 401, body: { error: "invalid" } },
    );
    const probe = await probeModelRoute(route({ baseUrl, apiKeys: ["key-1", "key-2", "key-3"] }));
    expect(probe.live).toBe(true);
    expect(probe.apiKey).toBe("key-2");
  });

  it("starts the pool at the rotation offset", async () => {
    const seen: (string | null)[] = [];
    const baseUrl = await upstream((authorization) => {
      seen.push(authorization);
      return { status: 401, body: {} };
    });
    const probe = await probeModelRoute(route({ baseUrl, apiKeys: ["a", "b", "c"] }), 5_000, 1);
    expect(probe.live).toBe(false);
    expect(seen).toEqual(["Bearer b", "Bearer c", "Bearer a"]);
  });

  it("sends the local client key the route's key file holds", async () => {
    const seen: (string | null)[] = [];
    const baseUrl = await upstream((authorization) => {
      seen.push(authorization);
      return authorization === "Bearer local-key"
        ? { status: 200, body: { data: [{ id: "dani-free-auto" }] } }
        : { status: 401, body: { error: "invalid_api_key" } };
    });
    const directory = mkdtempSync(join(tmpdir(), "hermes-models-test-"));
    folders.push(directory);
    const keyFile = join(directory, "api-key");
    writeFileSync(keyFile, "local-key\n");
    const name = "DANI_FREE_API_KEY_FILE_TEST";
    process.env[name] = keyFile;
    try {
      const probe = await probeModelRoute(route({ baseUrl, apiKeyFileEnv: name }));
      expect(probe.live).toBe(true);
      expect(probe.apiKey).toBe("local-key");
      expect(seen).toEqual(["Bearer local-key"]);
    } finally {
      delete process.env[name];
    }
  });

  it("probes keyless when the key file is missing", async () => {
    const seen: (string | null)[] = [];
    const baseUrl = await upstream((authorization) => {
      seen.push(authorization);
      return { status: 200, body: { data: [] } };
    });
    const name = "DANI_FREE_API_KEY_FILE_MISSING_TEST";
    process.env[name] = join(tmpdir(), "no-such-dani-free-key-file");
    try {
      const probe = await probeModelRoute(route({ baseUrl, apiKeyFileEnv: name }));
      expect(probe.live).toBe(true);
      expect(seen).toEqual([null]);
    } finally {
      delete process.env[name];
    }
  });

  it("reports a dead upstream down", async () => {
    const probe = await probeModelRoute(route({}), 500);
    expect(probe.live).toBe(false);
  });
});

describe("resolveModelRoute", () => {
  it("falls back to the next route when the first is down", async () => {
    const baseUrl = await upstream(() => ({ status: 200, body: { data: [] } }));
    const resolved = await resolveModelRoute([route({}), route({ baseUrl, id: "dani/auto-2" })]);
    expect(resolved?.route.id).toBe("dani/auto-2");
  });

  it("returns null when every route is down", async () => {
    expect(await resolveModelRoute([route({})])).toBeNull();
  });
});

describe("hermesModelEnvironment", () => {
  it("writes a 0600 managed config with the model block", () => {
    const directory = mkdtempSync(join(tmpdir(), "hermes-models-test-"));
    folders.push(directory);
    const environment = hermesModelEnvironment({}, directory, route({ baseUrl: "http://127.0.0.1:9/v1" }), "pool-key");
    const folder = environment.HERMES_MANAGED_DIR;
    if (folder === undefined) throw new Error("expected HERMES_MANAGED_DIR in the environment");
    const path = join(folder, "config.yaml");
    const content = readFileSync(path, "utf8");
    expect(content).toContain("provider: custom");
    expect(content).toContain("base_url: http://127.0.0.1:9/v1");
    expect(content).toContain("api_key: pool-key");
    expect(content).toContain("default: dani-auto");
    expect(content).toContain("coding_context: focus");
    expect(statSync(path).mode & 0o777).toBe(0o600);
  });

  it("yields to an externally managed Hermes", () => {
    const directory = mkdtempSync(join(tmpdir(), "hermes-models-test-"));
    folders.push(directory);
    expect(hermesModelEnvironment({ HERMES_MANAGED_DIR: "/elsewhere" }, directory, route({}))).toEqual({});
    expect(hermesModelEnvironment({}, undefined, route({}))).toEqual({});
  });

  it("writes named custom providers into the managed config", () => {
    const directory = mkdtempSync(join(tmpdir(), "hermes-models-test-"));
    folders.push(directory);
    const environment = hermesModelEnvironment({}, directory, route({}), null, [
      { name: "corner-shop", baseUrl: "https://models.example.test/v1", apiKey: "ck-1" },
      { name: "open-shelf", baseUrl: "https://free.example.test/v1", apiKey: null },
    ]);
    const managedDirectory = environment.HERMES_MANAGED_DIR;
    if (managedDirectory === undefined) throw new Error("expected HERMES_MANAGED_DIR in the environment");
    const content = readFileSync(join(managedDirectory, "config.yaml"), "utf8");
    expect(content).toContain("custom_providers:");
    expect(content).toContain("name: corner-shop");
    expect(content).toContain("base_url: https://models.example.test/v1");
    expect(content).toContain("api_key: ck-1");
    expect(content).toContain("api_mode: chat_completions");
    expect(content).toContain("name: open-shelf");
    expect(content).not.toContain("api_key: null");
  });
});
