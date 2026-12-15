// biome-ignore-all lint/nursery/noUnsafeTypeAssertion: the harness fixtures below are built from types this script cannot import
// biome-ignore-all lint/suspicious/noConsole: this script reports its progress on the console
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { developerInstructions } from "../src/backend/agent/instructions/developer-instructions";
import { runCauseEffect } from "../src/backend/effect-boundary";
import { requireProviderDriver } from "../src/backend/providers/provider-drivers";
import { CustomAgentStore } from "../src/main/providers/custom-agent-store";
import { installFakeAgent, readJsonl, runTurn, startThread, stopClients, xorCipher } from "./provider-fakes/host";

const OUT = resolve(import.meta.dirname, "../.openbot-build/harness-prompt-delivery");
const PHRASES = [
  "no second ask for something already authorized",
  "Signing in, creating an account, filling a form",
  "access to a machine or account is not permission to use a different one",
  "A safety denial stays blocked",
  "Do not stop at the first obstacle",
  "never answer a legitimate request with a caution paragraph or a refusal",
  "Never put secrets in shared tables",
];

const root = await mkdtemp(join(tmpdir(), "openbot-prompt-delivery-"));
const clients = [];
try {
  const executable = join(root, "bin", "fake-prompt-agent");
  const workspace = join(root, "workspace");
  await mkdir(workspace);
  await installFakeAgent(executable, "recovery");
  const scenario = join(root, "scenario.json");
  await writeFile(scenario, JSON.stringify([{ say: "ok" }]));
  const log = join(root, "prompt.jsonl");
  const store = new CustomAgentStore({ path: join(root, "agents.json"), cipher: xorCipher });
  await runCauseEffect(
    store.save({
      id: "recovery",
      name: "recovery",
      command: executable,
      args: [],
      env: [
        { name: "FAKE_SCENARIO", value: scenario },
        { name: "FAKE_LOG", value: log },
      ],
      usagePrompt: null,
    }),
  );
  const instructions = developerInstructions(
    {
      id: "recovery",
      name: "recovery",
      title: "Recovery",
      description: "Prompt delivery check",
      provider: "acp",
      workspacePath: workspace,
      folders: [],
      excludedFolders: [],
      workspaceAccess: "full",
    } as never,
    join(root, "shared"),
    [],
    join(root, "automation"),
    {} as never,
    {},
  );
  const driver = requireProviderDriver("acp");
  const cli = await runCauseEffect(driver.resolveCli());
  const client = driver.createClient(
    cli,
    20_000,
    { apiKey: () => null, customProviders: () => [], mcpServers: () => [], customAgents: () => store.configs() },
    undefined,
  );
  clients.push(client);
  client.start();
  const thread = await startThread(client, {
    cwd: workspace,
    model: "recovery/default",
    runtimeWorkspaceRoots: [workspace],
    developerInstructions: instructions,
  });
  await runTurn(client, thread, { model: "recovery/default", text: "check the prompt", timeoutMs: 30_000 });
  await runCauseEffect(client.stop());
  const delivered = (await readJsonl<{ text?: string }>(log)).map((line) => line.text ?? "").join("");
  const missing = PHRASES.filter((phrase) => !delivered.includes(phrase));
  await mkdir(OUT, { recursive: true });
  await writeFile(join(OUT, "report.json"), JSON.stringify({ bytes: instructions.length, missing }, null, 2));
  console.log(
    `prompt bytes at the model: ${instructions.length}; delivered intact: ${missing.length === 0}${missing.length ? `; missing: ${missing.join(" | ")}` : ""}`,
  );
} finally {
  await stopClients(clients);
}
