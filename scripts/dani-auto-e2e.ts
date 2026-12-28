import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { isRecord } from "../src/backend/protocol";
import {
  daniModelRoutes,
  hermesModelEnvironment,
  probeModelRoute,
  resolveModelRoute,
} from "../src/backend/providers/hermes/hermes-models";

const REPLY = "DANI_AUTO_E2E_OK";

function report(line: string): void {
  process.stdout.write(`${line}\n`);
}

const routes = daniModelRoutes();
for (const route of routes) {
  assert.equal(route.displayName, "Dani Auto");
  const probe = await probeModelRoute(route, 20_000);
  assert.ok(probe.live, `${route.baseUrl} did not answer GET /models`);
  assert.ok(probe.models.includes(route.model), `${route.baseUrl} no longer lists ${route.model}`);
  report(`listed: ${route.model}`);
}

const resolved = await resolveModelRoute(routes, (route) => probeModelRoute(route, 20_000));
assert.ok(resolved, "no Dani Auto route is live");
report(`resolved: ${resolved.route.model}`);

const response = await fetch(`${resolved.route.baseUrl}/chat/completions`, {
  method: "POST",
  headers: {
    "content-type": "application/json",
    ...(resolved.apiKey ? { authorization: `Bearer ${resolved.apiKey}` } : {}),
  },
  body: JSON.stringify({
    model: resolved.route.model,
    max_tokens: 400,
    messages: [{ role: "user", content: `Call the tool "reply" with the text ${REPLY}.` }],
    tools: [
      {
        type: "function",
        function: {
          name: "reply",
          description: "Send a reply.",
          parameters: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
        },
      },
    ],
  }),
  signal: AbortSignal.timeout(120_000),
});
const text = await response.text();
assert.equal(response.status, 200, `chat completion failed: ${text}`);
const body = JSON.parse(text);
assert.ok(isRecord(body) && Array.isArray(body.choices) && body.choices.length > 0, "no choices in the reply");
report(`chat: ${JSON.stringify(body.choices[0]).slice(0, 300)}`);

const root = await mkdtemp(join(tmpdir(), "dani-auto-e2e-"));
try {
  const home = join(root, "home");
  await mkdir(home, { recursive: true });
  const userConfigPath = join(home, "config.yaml");
  const userConfig = ["_config_version: 9", "cli:", "  skin: mono", "agent:", "  coding_context: auto", ""].join("\n");
  await writeFile(userConfigPath, userConfig);
  const environment = hermesModelEnvironment(
    { HERMES_HOME: home },
    join(root, "state"),
    resolved.route,
    resolved.apiKey,
  );
  assert.ok(environment.HERMES_MANAGED_DIR, "no managed Hermes config was written");
  const config = parseYaml(await readFile(join(environment.HERMES_MANAGED_DIR, "config.yaml"), "utf8"));
  assert.ok(isRecord(config) && isRecord(config.model) && isRecord(config.agent));
  assert.equal(config.model.provider, "custom");
  assert.equal(config.model.base_url, resolved.route.baseUrl);
  assert.equal(config.model.default, resolved.route.model);
  assert.equal(typeof config.model.api_key, "string");
  assert.equal(config.agent.coding_context, "auto", "the user's own agent setting was not kept");
  assert.equal(await readFile(userConfigPath, "utf8"), userConfig, "the user's own Hermes config changed");
} finally {
  await rm(root, { recursive: true, force: true });
}

report("dani-auto e2e passed");
