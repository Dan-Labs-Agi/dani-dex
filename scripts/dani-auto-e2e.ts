import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import {
  DANI_MODEL_ROUTES,
  daniHermesHome,
  daniHermesLayout,
  probeModelRoute,
  resolveModelRoute,
  writeDaniHermesConfig,
} from "../src/backend/hermes-models";
import { isRecord } from "../src/backend/protocol";

const REPLY = "DANI_AUTO_E2E_OK";

function report(line: string): void {
  process.stdout.write(`${line}\n`);
}

for (const route of DANI_MODEL_ROUTES) {
  assert.equal(route.displayName, "Dani Auto");
  const probe = await probeModelRoute(route, 20_000);
  assert.ok(probe.live, `${route.baseUrl} did not answer GET /models`);
  assert.ok(probe.models.includes(route.model), `${route.baseUrl} no longer lists ${route.model}`);
  report(`listed: ${route.model}`);
}

const resolved = await resolveModelRoute(DANI_MODEL_ROUTES, (route) => probeModelRoute(route, 20_000));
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
  const layout = daniHermesLayout(root);
  assert.equal(daniHermesHome(layout.launcher), layout.home);
  await mkdir(layout.home, { recursive: true });
  await writeFile(join(layout.home, "config.yaml"), ["_config_version: 9", "cli:", "  skin: mono", ""].join("\n"));
  assert.ok(writeDaniHermesConfig(layout.home, resolved.route, resolved.apiKey));
  const config = parseYaml(await readFile(join(layout.home, "config.yaml"), "utf8"));
  assert.ok(isRecord(config) && isRecord(config.model) && isRecord(config.cli) && isRecord(config.agent));
  assert.equal(config.model.provider, "custom");
  assert.equal(config.model.base_url, resolved.route.baseUrl);
  assert.equal(config.model.default, resolved.route.model);
  assert.equal(typeof config.model.api_key, "string");
  assert.equal(config.cli.expose_on_path, false);
  assert.equal(config.cli.skin, "mono");
  assert.equal(config._config_version, 9);
  assert.equal(config.agent.coding_context, "focus");
} finally {
  await rm(root, { recursive: true, force: true });
}

report("dani-auto e2e passed");
