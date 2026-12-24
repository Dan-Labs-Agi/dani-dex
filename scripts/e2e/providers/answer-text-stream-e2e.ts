import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { AGENT_PROVIDERS, type ConversationMessage, defaultProviderModel } from "@dani-dex/contracts/ipc";
import { clearTextLength, closeOpenMarks } from "@dani-dex/ui/features/conversation/streaming-text";
import { Effect } from "effect";
import { Marked } from "marked";
import { createRoot } from "solid-js";
import type { AgentBrowserHost } from "../../../src/backend/agent/turns/turn-lifecycle";

const OUT = resolve(import.meta.dirname, "../../../.dani-build/answer-text-stream-e2e");
const root = await mkdtemp(join(tmpdir(), "dani-dex-answer-text-stream-"));
const home = join(root, "home");
const userData = join(root, "user-data");
const executable = join(root, "bin", "codex");
const stepsFile = join(root, "steps.json");

process.env.HOME = home;
process.env.HERMES_HOME = join(home, ".hermes");
process.env.CODEX_HOME = join(home, ".codex");
process.env.OPENBOT_CODEX_PATH = executable;
mkdirSync(home, { recursive: true });

const { installFakeAgent } = await import("../../provider-fakes/host");
const { AgentService } = await import("../../../src/backend/agent/agent-service");
const { AgentStore } = await import("../../../src/backend/stores/agent-store");
const { runCauseEffect } = await import("../../../src/backend/effect-boundary");
const { MailboxStore } = await import("../../../src/backend/stores/mailbox-store");
const { DaniDexDatabase } = await import("../../../src/backend/dani-dex-database");
const { ROUTINE_NO_UPDATE_MARKER } = await import("../../../src/backend/agent/routines/routine-quiet-runs");
const { QUIET_ANSWER } = await import("../../../src/backend/messaging/messaging-prompt");
const rendererModule = (path: string) => import(resolve(import.meta.dirname, "../../../src/renderer/src", path));
const { toAgentMessages }: { toAgentMessages: (messages: ConversationMessage[], agentId: string) => Row[] } =
  await rendererModule("app-message-projection.ts");
const {
  naturalThreadRows,
}: { naturalThreadRows: (messages: Row[], provider: "codex", held: (message: Row) => boolean) => Row[] } =
  await rendererModule("features/conversation/narration-rows.ts");
const {
  createTurnStreamHold,
}: { createTurnStreamHold: (activeTurnId: () => string | null) => (message: Row) => boolean } = await rendererModule(
  "features/conversation/turn-stream-hold.ts",
);

interface Row {
  id: string;
  turnId?: string;
  author: string;
  kind?: string;
  body: string;
  streaming?: boolean;
}

const FIRST_NOTE = "Let me look at the **release notes** first.";
const SECOND_NOTE = "I found two open points. I check them now.";
const ANSWER = `Here is the **weekly plan** for you, with *some* notes and \`npm run build --watch\` in it. See [the full guide](https://example.com/guide/a_b_c?x=1) and https://example.com/docs_x/y for more.

## Two **bold parts** here

- First **strong item** with \`code\`
- Second item with ~~old text~~ new text
  - Nested *deep item* here
1. One thing [1] and array[0] = 5 * 3
2. ***Both at once*** done

> A quote with **bold words** inside

| Route | Method | Result |
| --- | --- | --- |
| \`/health\` | GET | **200** fine |
| \`/agents\` | GET | agent list |

After the table, a picture ![A red cat](https://example.com/cat.png) in the text.

\`\`\`ts
export async function start(path: string) {

  const x = \`a \${path}\`;
}
\`\`\`

Some snake_case_name and __init__ file. 中文**粗体**文字，然后继续。 The interval [0, 1) stays. It costs $5 and $$x + y$$ too. \\(a + b\\) end.

---

- [ ] Open task
- [x] Closed task

The last line is done.`;
const STEPS = [
  { say: FIRST_NOTE, startPhase: "commentary", phase: "commentary" },
  { tool: "cat notes.md" },
  { plan: "Check the open points" },
  { say: SECOND_NOTE, startPhase: "final_answer", phase: "commentary" },
  { tool: "cat points.md" },
  { say: FIRST_NOTE, startPhase: "final_answer", phase: "commentary" },
  { tool: "cat notes.md" },
  { say: SECOND_NOTE, startPhase: "commentary", phase: "commentary" },
  { tool: "cat points.md" },
  { say: ".", startPhase: "final_answer", phase: "commentary" },
  { tool: "sleep 1" },
  { say: ANSWER, startPhase: "final_answer", phase: "final_answer" },
];

interface ShownRow {
  id: string;
  kind: string | undefined;
  text: string;
}
const report: {
  passed: boolean;
  views: { active: boolean; rows: { id: string; length: number }[] }[];
  answerLengths: number[];
  longestWait: number;
  error?: string;
} = { passed: false, views: [], answerLengths: [], longestWait: 0 };

const marked = new Marked({ gfm: true });
const openHtml = (text: string) =>
  marked
    .parse(text, { async: false })
    .replace(/(?:\s*<\/[^>]+>\s*)+$/u, "")
    .trimEnd();

function checkEveryCut(): void {
  let shown = 0;
  let html = "";
  for (let end = 1; end <= ANSWER.length; end += 1) {
    const clear = clearTextLength(ANSWER.slice(0, end));
    report.longestWait = Math.max(report.longestWait, end - Math.max(clear, shown));
    if (clear <= shown) continue;
    shown = clear;
    const next = openHtml(closeOpenMarks(ANSWER.slice(0, clear)).text);
    assert.ok(
      next.startsWith(html),
      `Cut ${end} changes text that stands: ${JSON.stringify([html.slice(-80), next.slice(-80)])}`,
    );
    const prose = next.replace(/<pre>[\s\S]*/u, "").replace(/<[^>]*>/gu, "");
    assert.doesNotMatch(prose, /\*\*|~~|\]\(|\| /u, `Cut ${end} shows a raw mark.`);
    html = next;
  }
  assert.equal(shown, ANSWER.length, "The whole answer shows at its end.");
}

const unused = () => Effect.die(new Error("Not used by this check."));
const browser: AgentBrowserHost = {
  listTabs: () => [],
  toolCanUseTab: () => false,
  beginTakeover: unused,
  endTakeover: () => {},
  userControlTabFor: () => null,
  awaitUserControlRelease: unused,
  resolveUploadTarget: unused,
  handleDynamicTool: unused,
  onChanged: () => () => {},
  onControlChanged: () => () => {},
  onDocumentChanged: () => () => {},
  clearControls: () => {},
  endControl: () => {},
  close: () => Effect.void,
  clearAgentSession: () => Effect.void,
  shareTab: () => undefined,
  unshareThread: () => undefined,
  agentTab: () => null,
};

checkEveryCut();
writeFileSync(stepsFile, JSON.stringify(STEPS));
await installFakeAgent(executable, "codex-stream", {
  FAKE_STEPS_FILE: stepsFile,
  FAKE_MODEL: defaultProviderModel("codex"),
});
const database = new DaniDexDatabase(userData);
const store = new AgentStore(userData, home, database);
const mailbox = new MailboxStore(userData, store.sharedRoot, store.database);
const agents = new AgentService({
  store,
  mailbox,
  browser,
  preferredProvider: "codex",
  offProviders: AGENT_PROVIDERS.filter((provider) => provider !== "codex"),
});
try {
  await runCauseEffect(agents.initialize());
  const agent = await runCauseEffect(
    agents.createAgent({
      name: "Text stream",
      description: "Writes text, uses a tool, then writes more text.",
      avatarSeed: "text-stream",
      avatarHue: null,
      initialMessage: "Start.",
      provider: "codex",
    }),
  );
  let activeTurnId: string | null = null;
  const held = createRoot(() => createTurnStreamHold(() => activeTurnId));
  activeTurnId = "quiet-turn";
  for (const marker of [ROUTINE_NO_UPDATE_MARKER, "[SILENT]", QUIET_ANSWER])
    for (const written of [...marker].map((_, end) => marker.slice(0, end + 1)).concat(`${marker} `, `${marker}\n`))
      assert.ok(
        held({ id: "quiet", turnId: activeTurnId, author: "agent", kind: "text", body: written, streaming: true }),
        `${JSON.stringify(written)} does not show while the agent writes it.`,
      );
  const lengths = new Map<string, number>();
  let before: ShownRow[] = [];
  const deadline = Date.now() + 60_000;
  for (;;) {
    const conversation = await runCauseEffect(agents.readConversation(agent.id));
    activeTurnId = conversation.activeTurnId ?? null;
    const rows = naturalThreadRows(toAgentMessages(conversation.messages, agent.id), "codex", held)
      .filter((row) => row.kind !== "thinking" && row.author === "agent")
      .map((row): ShownRow => {
        const clear = row.streaming === true && row.kind === "text" ? clearTextLength(row.body) : row.body.length;
        const length = Math.max(clear, lengths.get(row.id) ?? 0);
        lengths.set(row.id, length);
        return { id: row.id, kind: row.kind, text: row.body.slice(0, length) };
      });
    assert.deepEqual(
      rows.slice(0, before.length).map((row) => row.id),
      before.map((row) => row.id),
      "A row that stands keeps its place, and a new row comes under it.",
    );
    for (const [index, row] of before.entries())
      assert.ok(rows[index]?.text.startsWith(row.text), `The text of ${row.id} only ever grows.`);
    if (JSON.stringify(rows) !== JSON.stringify(before))
      report.views.push({
        active: activeTurnId !== null,
        rows: rows.map(({ id, text }) => ({ id, length: text.length })),
      });
    before = rows;
    const answer = rows.find((row) => ANSWER.startsWith(row.text) && row.text.startsWith("Here"));
    if (activeTurnId && answer && report.answerLengths.at(-1) !== answer.text.length)
      report.answerLengths.push(answer.text.length);
    if (!activeTurnId && answer?.text === ANSWER) break;
    if (Date.now() > deadline) throw new Error("Timed out waiting for the end of the answer.");
    await new Promise((done) => setTimeout(done, 15));
  }
  const texts = before.filter((row) => row.kind === "text").map((row) => row.text);
  assert.deepEqual(texts, [FIRST_NOTE, SECOND_NOTE, ANSWER], "Each update shows once, and no filler shows.");
  assert.ok(
    before.findIndex((row) => row.kind === "plan") === 1,
    "The second update stays under the plan that came before it.",
  );
  assert.ok(report.answerLengths.length >= 5, "The answer grows in the window before the turn ends.");
  report.passed = true;
} catch (error) {
  report.error = error instanceof Error ? (error.stack ?? error.message) : String(error);
  process.exitCode = 1;
} finally {
  await runCauseEffect(agents.stop()).catch(() => {});
  database.close();
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  await rm(root, { recursive: true, force: true });
  process.stdout.write(`${report.passed ? "PASS" : "FAIL"} ${join(OUT, "report.json")}\n`);
  if (report.error) process.stdout.write(`${report.error}\n`);
}
