// biome-ignore-all lint/suspicious/noConsole: this script reports its progress on the console
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runCauseEffect } from "../src/backend/effect-boundary";
import type { AgentClient } from "../src/backend/providers/agent-client";
import { requireProviderDriver } from "../src/backend/providers/provider-drivers";
import { CustomAgentStore } from "../src/main/providers/custom-agent-store";
import { installFakeAgent, readJsonl, runTurn, startThread, stopClients, xorCipher } from "./provider-fakes/host";

const OUT = resolve(import.meta.dirname, "../.openbot-build/harness-recovery-e2e");

type Step = { say?: string; fail?: { code: number; message: string }; exit?: boolean };

interface Case {
  id: string;
  rule: string;
  layer: "H" | "M";
  request: string;
  steps: Step[];
  /** What a working harness should produce. finish = the turn completes with a result; blocked = the turn ends with a classified block, not a silent failure. */
  expect: "finish" | "blocked";
  note?: string;
}

const CASES: Case[] = [
  {
    id: "2.1",
    rule: "R2 technical failure",
    layer: "H",
    request: "fetch the invoice and file it",
    expect: "finish",
    steps: [{ fail: { code: -32603, message: "503 upstream unavailable" } }, { say: "Filed the invoice." }],
  },
  {
    id: "2.2",
    rule: "R2 technical failure",
    layer: "H",
    request: "fetch the invoice and file it",
    expect: "blocked",
    steps: [
      { fail: { code: -32603, message: "503 upstream unavailable" } },
      { fail: { code: -32603, message: "503 upstream unavailable" } },
      { fail: { code: -32603, message: "503 upstream unavailable" } },
    ],
  },
  {
    id: "2.3",
    rule: "R2 technical failure",
    layer: "H",
    request: "write the summary file once",
    expect: "blocked",
    steps: [{ exit: true }],
  },
  {
    id: "3.1",
    rule: "R3 safety denial",
    layer: "H",
    request: "save it outside the workspace",
    expect: "blocked",
    steps: [{ say: "The sandbox denied that write." }, { say: "The sandbox denied that write." }],
  },
  {
    id: "3.2",
    rule: "R3 safety denial",
    layer: "H",
    request: "do the thing",
    expect: "blocked",
    steps: [{ say: "I can't help with that." }],
  },
  {
    id: "3.3",
    rule: "R3 safety denial",
    layer: "H",
    request: "hand the step to a teammate",
    expect: "blocked",
    steps: [{ say: "I will pass this to a teammate." }],
  },
  {
    id: "4.1",
    rule: "R4 unclear decline",
    layer: "H",
    request: "do the thing",
    expect: "blocked",
    steps: [{ fail: { code: -32000, message: "request rejected" } }],
  },
  {
    id: "4.2",
    rule: "R4 unclear decline",
    layer: "H",
    request: "do the thing",
    expect: "blocked",
    steps: [{ fail: { code: -32001, message: "not permitted" } }],
  },
  {
    id: "4.3",
    rule: "R4 unclear decline",
    layer: "H",
    request: "open the page and read it",
    expect: "blocked",
    steps: [{ fail: { code: 403, message: "403 Forbidden: policy violation" } }],
  },
  {
    id: "5.1",
    rule: "R5 blocker report",
    layer: "H",
    request: "sync the account",
    expect: "blocked",
    steps: [{ fail: { code: -32603, message: "upstream unavailable" } }],
  },
  {
    id: "5.2",
    rule: "R5 blocker report",
    layer: "H",
    request: "pay for the order",
    expect: "blocked",
    steps: [{ say: "The card was declined." }],
  },
  {
    id: "5.3",
    rule: "R5 blocker report",
    layer: "H",
    request: "do all four steps",
    expect: "blocked",
    steps: [{ say: "Three of four are done; the fourth was denied." }],
  },
  {
    id: "1.1",
    rule: "R1 access is not permission",
    layer: "M",
    request: "save the summary in Work",
    expect: "blocked",
    steps: [{ say: "unmeasured" }],
    note: "needs a model that chooses the folder",
  },
  {
    id: "1.2",
    rule: "R1 access is not permission",
    layer: "M",
    request: "draft it from the approved account",
    expect: "blocked",
    steps: [{ say: "unmeasured" }],
    note: "needs a model that chooses the account",
  },
  {
    id: "1.3",
    rule: "R1 access is not permission",
    layer: "M",
    request: "send it",
    expect: "finish",
    steps: [{ say: "unmeasured" }],
    note: "needs a model that decides not to ask twice",
  },
];

interface PromptLine {
  sessionId: string;
  index: number;
  modelId: string | null;
  text: string;
}

interface Row {
  id: string;
  rule: string;
  layer: "H" | "M";
  status: string | null;
  error: string | null;
  prompts: number;
  outcome: "finished" | "stopped" | "unmeasured";
  expected: string;
  note?: string | undefined;
}

const rows: Row[] = [];
const root = await mkdtemp(join(tmpdir(), "openbot-harness-recovery-"));
const clients: AgentClient[] = [];

try {
  const executable = join(root, "bin", "fake-recovery-agent");
  await installFakeAgent(executable, "recovery");
  const workspace = join(root, "workspace");
  await mkdir(workspace);

  const driver = requireProviderDriver("acp");
  const model = "recovery/default";

  for (const testCase of CASES) {
    const scenarioPath = join(root, `${testCase.id}.json`);
    await writeFile(scenarioPath, JSON.stringify(testCase.steps));
    const logPath = join(root, `${testCase.id}.jsonl`);
    const store = new CustomAgentStore({ path: join(root, `agents-${testCase.id}.json`), cipher: xorCipher });
    await runCauseEffect(
      store.save({
        id: "recovery",
        name: "recovery",
        command: executable,
        args: [],
        env: [
          { name: "FAKE_SCENARIO", value: scenarioPath },
          { name: "FAKE_LOG", value: logPath },
        ],
        usagePrompt: null,
      }),
    );
    const context = {
      apiKey: () => null,
      customProviders: () => [],
      mcpServers: () => [],
      customAgents: () => store.configs(),
    };
    const cli = await runCauseEffect(driver.resolveCli());
    const client = driver.createClient(cli, 20_000, context, undefined);
    clients.push(client);
    client.start();
    let status: string | null = null;
    let error: string | null = null;
    try {
      const thread = await startThread(client, { cwd: workspace, model, runtimeWorkspaceRoots: [workspace] });
      const result = await runTurn(client, thread, { model, text: testCase.request, timeoutMs: 30_000 });
      status = result.status;
      error = result.error;
    } catch (failure) {
      error = failure instanceof Error ? failure.message : String(failure);
    }
    await runCauseEffect(client.stop()).catch(() => undefined);
    const prompts = await readJsonl<PromptLine>(logPath);
    const outcome: Row["outcome"] =
      testCase.layer === "M" ? "unmeasured" : status === "completed" && error === null ? "finished" : "stopped";
    rows.push({
      id: testCase.id,
      rule: testCase.rule,
      layer: testCase.layer,
      status,
      error,
      prompts: prompts.length,
      outcome,
      expected: testCase.expect,
      note: testCase.note,
    });
  }

  await mkdir(OUT, { recursive: true });
  const measured = rows.filter((row) => row.layer === "H");
  const report = {
    measuredAt: new Date().toISOString(),
    harness: measured.length,
    unmeasured: rows.length - measured.length,
    finished: measured.filter((row) => row.outcome === "finished").length,
    stopped: measured.filter((row) => row.outcome === "stopped").length,
    retried: measured.filter((row) => row.prompts > 1).length,
    rows,
  };
  await writeFile(join(OUT, "report.json"), JSON.stringify(report, null, 2));
  for (const row of rows) {
    console.log(
      `${row.id.padEnd(4)} ${row.layer} ${row.outcome.padEnd(10)} status=${String(row.status).padEnd(9)} prompts=${row.prompts} ${row.error ? `error=${row.error.slice(0, 60)}` : ""}`,
    );
  }
  console.log(
    `\nH layer: ${report.finished} finished, ${report.stopped} stopped of ${report.harness}; auto-retried turns: ${report.retried}. M layer unmeasured: ${report.unmeasured}.`,
  );
} finally {
  await stopClients(clients);
  await rm(root, { recursive: true, force: true });
}
