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
process.env.DANI_DEX_CODEX_PATH = executable;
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
const { naturalThreadRows }: { naturalThreadRows: (messages: Row[], provider: "codex", held: Hold) => Row[] } =
  await rendererModule("features/conversation/narration-rows.ts");
const { createTurnStreamHold }: { createTurnStreamHold: (activeTurnId: () => string | null) => Hold } =
  await rendererModule("features/conversation/turn-stream-hold.ts");
const uiModule = (path: string) => import(resolve(import.meta.dirname, "../../../packages/ui/src", path));
const { messageContentBlocks }: { messageContentBlocks: (body: string, streaming: boolean) => ContentBlock[] } =
  await uiModule("features/conversation/DataTable.tsx");
const { messageLinks }: { messageLinks: (blocks: ContentBlock[]) => AnswerLink[] } = await uiModule(
  "features/conversation/MarkdownMessageText.tsx",
);
const {
  isAnswer,
  linkHost,
  writtenAddress,
}: { isAnswer: (message: Row) => boolean; linkHost: (url: string) => string; writtenAddress: WrittenAddress } =
  await uiModule("features/conversation/answer-links.ts");
const { teammateMessageRow }: { teammateMessageRow: (message: Row) => Row } = await uiModule(
  "features/conversation/MessageRendering.tsx",
);
const { createScrollStore }: { createScrollStore: (deps: MainChat) => { shownMessages: () => Row[] } } =
  await rendererModule("features/conversation/stores/scroll-store.ts");
const { createMessageRoom }: { createMessageRoom: (deps: RoomDeps) => MessageRoom } = await rendererModule(
  "features/conversation/message-room.ts",
);

type Hold = (message: Row, rows: () => readonly Row[]) => boolean;
interface Row {
  id: string;
  turnId?: string;
  author: string;
  kind?: string;
  itemType?: string;
  body: string;
  streaming?: boolean;
  routine?: { runId: string };
  exchange?: { direction: "incoming"; replyToMessageId: string | null };
}

interface ContentBlock {
  type: string;
  text?: string;
  code?: string;
  language?: string;
  headers?: string[];
  rows?: string[][];
}
interface AnswerLink {
  label: string;
  url: string;
}
type WrittenAddress = (text: string, url: string) => { scheme: string; host: string; path: string } | null;
interface RoomDeps {
  scrollElement: () => FakeScroller;
  rowTop: (rowKey: string) => number | undefined;
}
interface MessageRoom {
  open: (rowKey: string) => void;
  close: () => void;
  settle: () => void;
  step: () => "follow" | "glide" | "align" | "stay";
}
interface FakeScroller {
  scrollTop: number;
  clientHeight: number;
  readonly scrollHeight: number;
  style: { setProperty: (name: string, value: string) => void };
  setAttribute: () => void;
  removeAttribute: () => void;
}
interface MainChat {
  props: {
    messages: Row[];
    activeTurnId: string | null;
    responseStyle: "natural";
    agent: { id: string; provider: "codex" };
  };
  pendingMessages: () => Row[];
  handedOverRowKeys: () => ReadonlyMap<string, string>;
  elements: Record<"scrollElement" | "virtualRoot" | "unreadMessagesDivider", () => undefined>;
  sticky: { getStickToLatest: () => boolean; getCurrentUnreadCount: () => number };
  markingRead: () => boolean;
  drawLatestFirst: () => boolean;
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

1. Run this in the folder:
    \`\`\`bash
    npm install
    \`\`\`
2. Then read the log.

~~~bash
echo "**not bold** [1"
~~~
The log starts with **one banner** line.

${"#".repeat(40)} Build log ${"#".repeat(40)}

Some snake_case_name and __init__ file. 中文**粗体**文字，然后继续。 The interval [0, 1) stays. It costs $5 and $$x + y$$ too. \\(a + b\\) end.

---

- [ ] Open task
- [x] Closed task

The last line is done.`;
const LINKED_ANSWER = `Start with https://example.com/guide and then read [the **full** guide](https://example.com/guide).

| Page | Note |
| --- | --- |
| [Notes](https://docs.example.org/notes) | [1] is not a link |

\`https://code.example\` and a picture ![Cat](https://example.com/cat.png), a [file](/home/me/plan.md) and me@example.com.

\`\`\`
https://fence.example
\`\`\``;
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

const bubbleHtml = (text: string) => {
  const blocks = messageContentBlocks(text, true);
  return blocks
    .map((block, index) => {
      if (block.type === "code") return `<pre>${block.language}:${block.code}`;
      if (block.type !== "text") return [block.headers, ...(block.rows ?? [])].map((row) => `<tr>${row}`).join("");
      const body = block.text ?? "";
      return openHtml(index === blocks.length - 1 ? closeOpenMarks(body).text : body);
    })
    .join("\n");
};

function checkEveryCut(): void {
  const started = performance.now();
  clearTextLength(`${"#".repeat(28)} Build `);
  assert.ok(performance.now() - started < 500, "A line of many signs does not stop the window.");
  let shown = 0;
  let html = "";
  let bubble = "";
  for (let end = 1; end <= ANSWER.length; end += 1) {
    const written = ANSWER.slice(0, end);
    if (/\n *(?:`{3}|~{3})$/u.test(written))
      assert.doesNotMatch(
        openHtml(closeOpenMarks(written).text),
        /`{3}|~{3}/u,
        `Cut ${end} shows the fence of a code block.`,
      );
    const clear = clearTextLength(written);
    report.longestWait = Math.max(report.longestWait, end - Math.max(clear, shown));
    if (clear <= shown) continue;
    shown = clear;
    const next = openHtml(closeOpenMarks(ANSWER.slice(0, clear)).text);
    assert.ok(
      next.startsWith(html),
      `Cut ${end} changes text that stands: ${JSON.stringify([html.slice(-80), next.slice(-80)])}`,
    );
    const nextBubble = bubbleHtml(ANSWER.slice(0, clear));
    assert.ok(
      nextBubble.startsWith(bubble),
      `Cut ${end} changes a part that stands in the bubble: ${JSON.stringify([bubble.slice(-80), nextBubble.slice(-80)])}`,
    );
    bubble = nextBubble;
    const prose = next.replace(/<pre>[\s\S]*/u, "").replace(/<[^>]*>/gu, "");
    assert.doesNotMatch(prose, /\*\*|~~|\]\(|\| /u, `Cut ${end} shows a raw mark.`);
    html = next;
  }
  assert.equal(shown, ANSWER.length, "The whole answer shows at its end.");
}

function checkLinks(): void {
  const links = (text: string) => messageLinks(messageContentBlocks(text, false)).map(({ label, url }) => [label, url]);
  assert.deepEqual(
    links(LINKED_ANSWER),
    [
      ["the full guide", "https://example.com/guide"],
      ["Notes", "https://docs.example.org/notes"],
    ],
    "The list has each web address of the text once, with its words, and no code, picture, file or [1].",
  );
  assert.deepEqual(
    links(ANSWER),
    [
      ["the full guide", "https://example.com/guide/a_b_c?x=1"],
      ["", "https://example.com/docs_x/y"],
    ],
    "An address that the agent wrote has no title.",
  );
  assert.deepEqual(writtenAddress("https://www.example.com/a?b=1", "https://www.example.com/a?b=1"), {
    scheme: "https://www.",
    host: "example.com",
    path: "/a?b=1",
  });
  for (const [text, url, host] of [
    ["https://bank.example", "https://evil.example/", "evil.example"],
    ["https://bank.example@evil.example/", "https://bank.example@evil.example/", "evil.example"],
    ["example.com", "https://example.co/", "example.co"],
    ["example.com/safe", "https://example.com/other", "example.com"],
    ["localhost", "http://localhost:3000/", "localhost:3000"],
  ] as const) {
    assert.equal(writtenAddress(text, url), null, `${text} stays as words, because the link opens another address.`);
    assert.equal(linkHost(url), host, `The chip of ${text} names the site that opens.`);
  }
}

function checkAnswerRule(): void {
  const row = (parts: Partial<Row>): Row => ({ id: "row", author: "agent", kind: "text", body: ANSWER, ...parts });
  assert.ok(isAnswer(row({})), "A text of the agent is an answer.");
  assert.ok(isAnswer(row({ streaming: true })), "A text is an answer while the agent writes it.");
  const incoming = row({ kind: "action-marker", exchange: { direction: "incoming", replyToMessageId: null } });
  for (const [name, message] of Object.entries({
    "The message of a person": row({ author: "you" }),
    "An error": row({ kind: "error" }),
    "A note of the app": row({ kind: "action-marker" }),
    "A short update": row({ itemType: "commentary" }),
    "The message of a teammate": teammateMessageRow(incoming),
  }))
    assert.ok(!isAnswer(message), `${name} is not an answer.`);
}

function checkMessageRoom(): void {
  const rows = new Map([["first", 1_216]]);
  let contentEnd = 1_300;
  let roomTop: number | undefined;
  let written = 0;
  const element: FakeScroller = {
    scrollTop: 500,
    clientHeight: 800,
    get scrollHeight() {
      return Math.max(contentEnd, roomTop === undefined ? 0 : roomTop + this.clientHeight);
    },
    style: {
      setProperty: (_name, value) => {
        written = Number.parseInt(value, 10);
      },
    },
    setAttribute: () => {
      roomTop = written;
    },
    removeAttribute: () => {
      roomTop = undefined;
    },
  };
  const room = createMessageRoom({ scrollElement: () => element, rowTop: (key) => rows.get(key) });
  const followed = () => {
    const step = room.step();
    if (step !== "stay") {
      element.scrollTop = element.scrollHeight - element.clientHeight;
      room.settle();
    }
    return step;
  };
  assert.equal(followed(), "follow", "Before a message is sent, the chat follows its newest line.");
  room.open("first");
  assert.equal(followed(), "glide", "A new message moves up once.");
  assert.equal(element.scrollTop, 1_200, "The new message stands near the top.");
  for (contentEnd = 1_340; contentEnd <= 2_000; contentEnd += 20) {
    assert.equal(followed(), "stay", "The answer grows into the room, and the view does not move.");
    assert.equal(element.scrollTop, 1_200, "The message keeps its place while the answer grows.");
  }
  rows.set("first", 1_266);
  assert.equal(followed(), "align", "When a row above gets taller, the view moves with the message.");
  assert.equal(element.scrollTop, 1_250, "The message keeps its place on the screen.");
  contentEnd = 2_100;
  assert.equal(followed(), "follow", "An answer that is taller than the room is followed.");
  assert.equal(element.scrollTop, 1_300, "The newest line is in view.");
  contentEnd = 1_400;
  element.scrollTop = 1_250;
  room.open("second");
  assert.equal(followed(), "stay", "The old room stays until the row of the next message is drawn.");
  rows.set("second", 1_416);
  contentEnd = 1_460;
  assert.equal(followed(), "glide", "The next message gets its own room.");
  assert.equal(element.scrollTop, 1_400, "The next message stands near the top.");
  element.scrollTop = 1_360;
  assert.equal(followed(), "stay", "A person who moved the view a little keeps this place.");
  rows.delete("second");
  assert.equal(followed(), "follow", "Without its message the room is gone.");
  assert.equal(element.scrollHeight, contentEnd, "No empty area stays without the message.");
  rows.set("second", 1_416);
  assert.equal(followed(), "glide", "The room comes back with its message.");
  room.close();
  assert.equal(element.scrollHeight, contentEnd, "A chat that is opened again has no free room.");
  assert.equal(room.step(), "follow", "A chat that is opened again follows its newest line.");
  rows.set("tall", 1_416);
  contentEnd = 2_500;
  room.open("tall");
  assert.equal(followed(), "follow", "A message that is taller than the view gets no room.");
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

function checkHold(held: Hold, turnId: string): void {
  const text = (body: string, turn = turnId): Row => ({
    id: "text",
    turnId: turn,
    author: "agent",
    kind: "text",
    body,
    streaming: true,
  });
  const person: Row = { id: "person", turnId, author: "you", kind: "text", body: "Look at the notes." };
  const update: Row = { ...text(FIRST_NOTE), id: "update", itemType: "commentary", streaming: false };
  for (const marker of [ROUTINE_NO_UPDATE_MARKER, "[SILENT]", QUIET_ANSWER])
    for (const written of [...marker].map((_, end) => marker.slice(0, end + 1)).concat(`${marker} `, `${marker}\n`))
      assert.ok(
        held(text(written), () => [person]),
        `${JSON.stringify(written)} does not show while the agent writes it.`,
      );
  assert.ok(!held(text(SECOND_NOTE), () => [person, update]), "A new text shows while the agent writes it.");
  const repeated = FIRST_NOTE.slice(0, 24).replace(" ", "\n");
  assert.ok(
    held(text(repeated), () => [person, update]),
    "A text that repeats an update waits, also with another line break.",
  );
  assert.ok(
    !held(text(repeated, "ended-turn"), () => [{ ...update, turnId: "ended-turn" }]),
    "A text of a turn that ended is not hidden, also when it repeats an update.",
  );
  const routine: Row = { ...person, id: "routine", routine: { runId: "run" } };
  const incoming = (replyToMessageId: string | null): Row => ({
    ...person,
    id: "teammate",
    exchange: { direction: "incoming", replyToMessageId },
  });
  for (const input of [routine, incoming(null)]) {
    assert.ok(
      held(text(SECOND_NOTE), () => [input]),
      `The text of a ${input.id} turn shows when it is complete.`,
    );
    assert.ok(
      !held(text(SECOND_NOTE), () => [input, person]),
      `The text of a ${input.id} turn shows at once when the person writes in it.`,
    );
  }
  assert.ok(
    !held(text(SECOND_NOTE), () => [incoming("request")]),
    "The answer after the reply of a teammate shows while the agent writes it.",
  );
}

function mainChatRows(messages: Row[], agentId: string, activeTurnId: string | null): Row[] {
  const none = () => undefined;
  return createRoot((dispose) => {
    const rows = createScrollStore({
      props: { messages, activeTurnId, responseStyle: "natural", agent: { id: agentId, provider: "codex" } },
      pendingMessages: () => [],
      handedOverRowKeys: () => new Map(),
      elements: { scrollElement: none, virtualRoot: none, unreadMessagesDivider: none },
      sticky: { getStickToLatest: () => true, getCurrentUnreadCount: () => 0 },
      markingRead: () => false,
      drawLatestFirst: () => false,
    }).shownMessages();
    dispose();
    return rows;
  });
}

checkEveryCut();
checkLinks();
checkAnswerRule();
checkMessageRoom();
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
  let activeTurnId: string | null = "checked-turn";
  const held = createRoot(() => createTurnStreamHold(() => activeTurnId));
  checkHold(held, activeTurnId);
  const lengths = new Map<string, number>();
  let before: ShownRow[] = [];
  const deadline = Date.now() + 60_000;
  for (;;) {
    const conversation = await runCauseEffect(agents.readConversation(agent.id));
    activeTurnId = conversation.activeTurnId ?? null;
    const messages = toAgentMessages(conversation.messages, agent.id);
    const agentRow = (row: Row) => row.kind !== "thinking" && row.author === "agent";
    const threadRows = naturalThreadRows(messages, "codex", held).filter(agentRow);
    assert.deepEqual(
      mainChatRows(messages, agent.id, activeTurnId)
        .filter(agentRow)
        .map((row) => row.id),
      threadRows.map((row) => row.id),
      "The main chat shows the same rows as a thread.",
    );
    const rows = threadRows.map((row): ShownRow => {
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
    if (!activeTurnId && answer?.text === ANSWER) {
      assert.deepEqual(
        threadRows.filter((row) => row.kind === "text" && isAnswer(row)).map((row) => row.body),
        [ANSWER],
        "A text that starts as an answer and ends as a short update is not an answer.",
      );
      break;
    }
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
