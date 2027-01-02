import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Effect } from "effect";
import { AgentService } from "../../../src/backend/agent/agent-service";
import type { AgentBrowserHost } from "../../../src/backend/agent/turns/turn-lifecycle";
import { DaniDexDatabase } from "../../../src/backend/dani-dex-database";
import { runCauseEffect } from "../../../src/backend/effect-boundary";
import { type MessagingCredentials, MessagingService } from "../../../src/backend/messaging/messaging-service";
import type {
  InboundFile,
  InboundMessage,
  MessagingDriver,
  TransportSink,
} from "../../../src/backend/messaging/messaging-types";
import { AgentStore } from "../../../src/backend/stores/agent-store";
import { MailboxStore } from "../../../src/backend/stores/mailbox-store";
import { SidebarLayoutStore } from "../../../src/backend/stores/sidebar-layout-store";

const OUT = resolve(import.meta.dirname, "../../../.dani-build/whatsapp-voice-note-e2e");
const WORKSPACE = "T-voice-e2e";
const root = await mkdtemp(join(tmpdir(), "dani-dex-voice-note-"));
const userData = join(root, "user-data");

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

let sink: TransportSink | null = null;
const driver: MessagingDriver = {
  platform: "slack",
  requiredCredential: "botToken",
  createAdapter: () => ({
    platform: "slack",
    identify: () =>
      Effect.succeed({
        workspaceId: WORKSPACE,
        workspaceName: "voice workspace",
        botUserId: "bot",
        appId: "app",
        missingScopes: [],
      }),
    post: () => Effect.succeed("posted"),
    edit: () => Effect.succeed("posted"),
    postPrivate: unused,
    react: () => Effect.void,
    postAnswer: unused,
    upload: unused,
    history: () => Effect.succeed([]),
    recent: unused,
    download: (_file, destination) => Effect.promise(() => writeFile(destination, "audio")),
    authorName: () => Effect.succeed("Owner"),
    placeName: () => Effect.succeed("channel"),
    places: unused,
    mention: (userId) => `@${userId}`,
  }),
  createTransport: () => ({
    start: (next) => {
      sink = next;
      next.state("connected");
    },
    reconnect: () => {},
    stop: () => Effect.void,
  }),
};

const values = new Map<string, Record<string, string>>();
const credentials: MessagingCredentials = {
  keys: () => [...values.keys()],
  status: (id) => (values.has(id) ? "saved" : "missing"),
  get: (id) => values.get(id) ?? null,
  set: (id, value) => Effect.sync(() => void values.set(id, value)),
  clear: (id) => Effect.sync(() => void values.delete(id)),
  retain: () => Effect.void,
};

function audio(id: string, voiceNote: boolean): InboundFile {
  return {
    id,
    name: `${voiceNote ? "voice" : "audio"}-${id}.ogg`,
    mimeType: "audio/ogg",
    size: 5,
    url: id,
    ...(voiceNote ? { voiceNote } : {}),
  };
}

function inbound(id: string, text: string, file: InboundFile): InboundMessage {
  const channel = `D-${id}`;
  return {
    dedupKey: id,
    platformChannelId: channel,
    threadKey: channel,
    target: { platformChannelId: channel, replyThreadId: null },
    platformMessageId: id,
    isDirect: true,
    requiresLink: false,
    authorId: `sender-${id}`,
    text,
    mentionedUserIds: [],
    files: [file],
  };
}

const database = new DaniDexDatabase(userData);
const store = new AgentStore(userData, join(root, "home"), database);
const mailbox = new MailboxStore(userData, store.sharedRoot, store.database);
const sidebar = new SidebarLayoutStore(join(userData, "sidebar-layout.json"));
await runCauseEffect(sidebar.initialize());
await runCauseEffect(store.initialize());
await runCauseEffect(mailbox.initialize());
const agents = new AgentService({ store, mailbox, browser, sidebarLayout: sidebar });
const record = agents.messaging.store.ensureConnection("slack", WORKSPACE, WORKSPACE);
const transcribed: string[] = [];
const messaging = new MessagingService({
  threads: agents.messaging,
  agents: {
    listAgents: () => agents.listAgents(),
    respondToApproval: (input) => agents.respondToApproval(input),
    approvalExecutionThreadId: (requestId) => agents.approvalExecutionThreadId(requestId),
    onEvent: () => () => {},
    createAgentProfile: (input) => agents.createAgentProfile(input),
    createMemory: (input) => agents.createMemory(input),
    ensureDeletable: (agentId) => agents.ensureAgentDeletable(agentId),
    deleteAgent: (agentId) => agents.deleteAgent(agentId),
    sidebarChatIds: () => agents.sidebarChatIds(),
  },
  credentials,
  drivers: [driver],
  downloadsRoot: join(userData, "messaging-downloads"),
  sidebar,
  transcribeVoiceNote: (path) =>
    Effect.suspend(() => {
      transcribed.push(path);
      return path.includes("broken")
        ? Effect.fail({ reason: "no voice model" })
        : Effect.succeed("Open the quarterly report");
    }),
});

async function delivered(message: InboundMessage): Promise<string> {
  assert.ok(sink, "The transport did not start.");
  sink.message(message);
  const key = `messaging:${record.connectionId}:${message.dedupKey}`;
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const context = mailbox.deliveryForKey(key);
    if (context) return context.delivery.text;
    await new Promise((done) => setTimeout(done, 10));
  }
  throw new Error(`No delivery for ${message.dedupKey}.`);
}

try {
  const agent = await runCauseEffect(
    agents.createAgentProfile({
      name: "Voice",
      title: "Assistant",
      description: "Voice note check.",
      avatarSeed: "voice",
      avatarHue: null,
      startOnRunnableProvider: false,
    }),
  );
  agents.messaging.store.updateConnection(record.connectionId, { enabled: true, orchestratorAgentId: agent.id });
  await runCauseEffect(credentials.set(record.connectionId, { botToken: "fake" }));
  await runCauseEffect(messaging.start());

  const spoken = await delivered(inbound("spoken", "", audio("spoken", true)));
  assert.equal(spoken, "Open the quarterly report");
  const captioned = await delivered(inbound("captioned", "For Monday", audio("captioned", true)));
  assert.equal(captioned, "For Monday\n\nOpen the quarterly report");
  const broken = await delivered(inbound("broken", "", audio("broken", true)));
  assert.equal(broken, "(dani-dex could not transcribe the voice note voice-broken.ogg.)");
  const music = await delivered(inbound("music", "Listen", audio("music", false)));
  assert.equal(music, "Listen");
  assert.equal(transcribed.length, 3);

  mkdirSync(OUT, { recursive: true });
  writeFileSync(
    join(OUT, "report.json"),
    `${JSON.stringify({ passed: true, spoken, captioned, broken, music, liveWhatsApp: false, realDecoder: false }, null, 2)}\n`,
  );
  process.stdout.write("Voice notes: transcript, caption, failure and plain audio routes passed.\n");
} finally {
  await runCauseEffect(messaging.stop());
  await runCauseEffect(agents.stop());
  database.close();
  await rm(root, { recursive: true, force: true }).catch(() => undefined);
}
process.exit(0);
