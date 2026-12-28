import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { AGENT_PROVIDERS } from "@dani-dex/contracts/ipc";
import { SLACK_BOT_SCOPES } from "@dani-dex/contracts/slack-app";
import { serve } from "bun";
import { verifySlackSignature } from "../../cloud/remote/api/src/tokens";
import { AgentService } from "../../src/backend/agent/agent-service";
import type { AgentBrowserHost } from "../../src/backend/agent/turns/turn-lifecycle";
import { DaniDexDatabase } from "../../src/backend/dani-dex-database";
import { runCauseEffect } from "../../src/backend/effect-boundary";
import { type MessagingCredentials, MessagingService } from "../../src/backend/messaging/messaging-service";
import type { MessagingIngress } from "../../src/backend/messaging/messaging-types";
import { slackDriver } from "../../src/backend/messaging/slack/slack-driver";
import { AgentStore } from "../../src/backend/stores/agent-store";
import { MailboxStore } from "../../src/backend/stores/mailbox-store";
import { SidebarLayoutStore } from "../../src/backend/stores/sidebar-layout-store";
import { installFakeAgent } from "../provider-fakes/host";

const WORKSPACE = "TTHREAD";
const APP = "ATHREAD";
const BOT = "UBOT";
const PERSON = "UREQUESTER";
const CHANNEL = "CDESIGN";
const DM = "DDESIGN";
const ROOT_TS = "1700000000.001000";
const SEEK_TS = "1700000000.002000";
const DM_TS = "1700000000.003000";
const REPLY_TS = "1700000000.004000";
const BOT_TS = "1700000000.005000";
const FORGED_TS = "1700000000.006000";

interface SlackCall {
  method: string;
  body: URLSearchParams;
  ts?: string;
}

interface SlackMessage {
  type: string;
  channel: string;
  channel_type: string;
  user: string;
  ts: string;
  thread_ts?: string;
  text: string;
}

async function waitFor<T>(label: string, read: () => T | undefined): Promise<T> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const value = read();
    if (value !== undefined) return value;
    assert.ok(Date.now() < deadline, `Timed out waiting for ${label}`);
    await delay(20);
  }
}

export async function checkSlackConversations(
  root: string,
  browser: AgentBrowserHost,
  credentials: MessagingCredentials,
  ingressFixture: MessagingIngress,
) {
  const executable = join(root, "hermes");
  const home = join(root, "home");
  const userData = join(root, "data");
  await mkdir(home, { recursive: true });
  await installFakeAgent(executable, "hermes", { FAKE_REPLY_MS: "100" });
  const previousHermes = process.env.DANI_DEX_HERMES_PATH;
  const previousHermesHome = process.env.HERMES_HOME;
  process.env.DANI_DEX_HERMES_PATH = executable;
  process.env.HERMES_HOME = join(home, ".hermes");
  const secret = randomBytes(32).toString("hex");
  const calls: SlackCall[] = [];
  let receive: Parameters<MessagingIngress["handle"]>[0] = null;
  const releaseLookup = Promise.withResolvers<void>();
  let nextPost = 0;
  const slack = serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const path = new URL(request.url).pathname;
      const body = await request.text();
      if (path === "/events") {
        const bytes = Buffer.from(body);
        const timestamp = request.headers.get("x-slack-request-timestamp") ?? "";
        if (!verifySlackSignature(bytes, timestamp, request.headers.get("x-slack-signature") ?? "", secret))
          return new Response(null, { status: 401 });
        assert.ok(receive);
        const answer = await runCauseEffect(
          receive(WORKSPACE, {
            platform: "slack",
            kind: "events",
            retryNum: request.headers.has("x-slack-retry-num") ? 1 : null,
            body: bytes,
          }),
        );
        return new Response(null, { status: answer.status });
      }
      const method = path.replace(/^\/api\//u, "");
      const fields = new URLSearchParams(body);
      const call: SlackCall = { method, body: fields };
      calls.push(call);
      let result: object = {};
      switch (method) {
        case "auth.test":
          result = { team_id: WORKSPACE, user_id: BOT, bot_id: "BTHREAD", team: "Test workspace" };
          break;
        case "bots.info":
          result = { bot: { app_id: APP } };
          break;
        case "users.info":
          await releaseLookup.promise;
          result = { user: { real_name: "Slack requester" } };
          break;
        case "conversations.info":
          result = { channel: { name: "design" } };
          break;
        case "conversations.list":
          result = { channels: [] };
          break;
        case "conversations.replies":
          result = { messages: [] };
          break;
        case "chat.postMessage":
          call.ts = `1700000001.${String(++nextPost).padStart(6, "0")}`;
          result = { ts: call.ts };
          break;
        case "chat.update":
          result = { ts: fields.get("ts") };
          break;
        case "reactions.add":
        case "reactions.remove":
          break;
        default:
          return Response.json({ ok: false, error: "unexpected_method" });
      }
      return Response.json({ ok: true, ...result }, { headers: { "x-oauth-scopes": SLACK_BOT_SCOPES.join(",") } });
    },
  });

  const database = new DaniDexDatabase(userData);
  const store = new AgentStore(userData, home, database);
  const mailbox = new MailboxStore(userData, store.sharedRoot, store.database);
  const sidebar = new SidebarLayoutStore(join(userData, "sidebar-layout.json"));
  const agents = new AgentService({
    store,
    mailbox,
    browser,
    sidebarLayout: sidebar,
    preferredProvider: "dani",
    offProviders: AGENT_PROVIDERS.filter((provider) => provider !== "dani"),
  });
  const ingress: MessagingIngress = {
    ...ingressFixture,
    handle: (handler) => {
      receive = handler;
    },
  };
  const messaging = new MessagingService({
    threads: agents.messaging,
    agents: {
      listAgents: () => agents.listAgents(),
      respondToApproval: (input) => agents.respondToApproval(input),
      approvalExecutionThreadId: (requestId) => agents.approvalExecutionThreadId(requestId),
      onEvent: (listener) => {
        agents.on("event", listener);
        return () => agents.off("event", listener);
      },
      createAgentProfile: (input) => agents.createAgentProfile(input),
      createMemory: (input) => agents.createMemory(input),
      ensureDeletable: (agentId) => agents.ensureAgentDeletable(agentId),
      deleteAgent: (agentId) => agents.deleteAgent(agentId),
      sidebarChatIds: () => agents.sidebarChatIds(),
    },
    credentials,
    drivers: [slackDriver({ ingress, origin: slack.url.origin })],
    downloadsRoot: join(userData, "messaging-downloads"),
    ingress,
    sidebar,
  });

  async function send(eventId: string, event: SlackMessage, options: { retry?: boolean; forged?: boolean } = {}) {
    const body = JSON.stringify({
      type: "event_callback",
      team_id: WORKSPACE,
      api_app_id: APP,
      event_id: eventId,
      event,
    });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac("sha256", options.forged ? "incorrect" : secret).update(`v0:${timestamp}:${body}`);
    const response = await fetch(new URL("/events", slack.url), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-slack-request-timestamp": timestamp,
        "x-slack-signature": `v0=${signature.digest("hex")}`,
        ...(options.retry ? { "x-slack-retry-num": "1" } : {}),
      },
      body,
    });
    assert.equal(response.status, options.forged ? 401 : 200);
  }

  try {
    await runCauseEffect(sidebar.initialize());
    await runCauseEffect(agents.initialize());
    const record = agents.messaging.store.ensureConnection("slack", WORKSPACE, "Test workspace");
    agents.messaging.store.updateConnection(record.connectionId, { enabled: true });
    await runCauseEffect(credentials.set(record.connectionId, { botToken: "fake-slack-integration-token" }));
    await runCauseEffect(messaging.start());
    const orchestrator = await runCauseEffect(
      messaging.addOrchestrator("slack", { workspaceId: WORKSPACE, provider: "dani" }),
    );
    const delivery = (channel: string, ts: string) =>
      mailbox.deliveryForKey(`messaging:${record.connectionId}:${channel}:${ts}`);
    const channelMessage = { channel: CHANNEL, channel_type: "channel", user: PERSON };
    const dmMessage = { channel: DM, channel_type: "im", user: "UDMREQUESTER", type: "message" };
    const mention = { ...channelMessage, type: "app_mention", ts: ROOT_TS, text: `<@${BOT}> Do the design work.` };
    await send("forged", { ...dmMessage, ts: FORGED_TS, text: "Do not run." }, { forged: true });
    await send("bot", { ...dmMessage, ts: BOT_TS, user: BOT, text: "Do not loop." });
    await send("root", mention);
    await waitFor("the blocked Slack user lookup", () => calls.find(({ method }) => method === "users.info"));
    await send("root", mention, { retry: true });
    await send("other-event-id", mention);
    await send("follow-up", {
      ...channelMessage,
      type: "message",
      thread_ts: ROOT_TS,
      ts: SEEK_TS,
      text: "Check it again.",
    });
    assert.equal(agents.messaging.store.linkByKey(record.connectionId, CHANNEL, ROOT_TS), null);
    releaseLookup.resolve();
    await send("dm", { ...dmMessage, ts: DM_TS, text: "Start a private task." });
    await send("dm-reply", { ...dmMessage, thread_ts: DM_TS, ts: REPLY_TS, text: "Continue the private task." });

    const expected = [
      [CHANNEL, ROOT_TS, SEEK_TS],
      [DM, DM_TS, REPLY_TS],
    ];
    for (const [channel, rootTs, nextTs] of expected) {
      assert.ok(channel && rootTs && nextTs);
      const first = await waitFor(
        `the first agent delivery in ${channel}`,
        () => delivery(channel, rootTs) ?? undefined,
      );
      const next = await waitFor(
        `the follow-up agent delivery in ${channel}`,
        () => delivery(channel, nextTs) ?? undefined,
      );
      const link = agents.messaging.store.linkByKey(record.connectionId, channel, rootTs);
      assert.ok(link);
      assert.equal(link.agentId, orchestrator.agentId);
      assert.equal(mailbox.messagingOrigin(first.delivery.id)?.linkId, link.linkId);
      assert.equal(mailbox.messagingOrigin(next.delivery.id)?.linkId, link.linkId);
      await waitFor("two answers in the same Slack thread", () => {
        const posts = calls.filter(
          ({ method, body }) =>
            method === "chat.postMessage" && body.get("channel") === channel && body.get("thread_ts") === rootTs,
        );
        if (posts.length < 2) return undefined;
        for (const post of posts) {
          const updates = calls.filter(
            ({ method, body }) =>
              method === "chat.update" && body.get("channel") === channel && body.get("ts") === post.ts,
          );
          const final = updates.findIndex(({ body }) => body.get("text") === "Done.");
          if (final === -1) return undefined;
          assert.ok(
            [post, ...updates.slice(0, final)].some(({ body }) => body.get("text") === "Working on it…"),
            "The answer did not replace a working status.",
          );
        }
        return true;
      });
    }
    assert.equal(calls.filter(({ method }) => method === "chat.postMessage").length, 4);
    assert.equal(delivery(DM, BOT_TS), null);
    assert.equal(delivery(DM, FORGED_TS), null);
    assert.notEqual(
      agents.messaging.store.linkByKey(record.connectionId, CHANNEL, ROOT_TS)?.linkId,
      agents.messaging.store.linkByKey(record.connectionId, DM, DM_TS)?.linkId,
    );
    return {
      agentTurns: 4,
      slackThreads: 2,
      duplicateEvents: "ignored",
      botEvent: "ignored",
      badSignature: "rejected",
    };
  } finally {
    releaseLookup.resolve();
    await runCauseEffect(messaging.stop());
    await runCauseEffect(agents.stop());
    database.close();
    slack.stop(true);
    if (previousHermes === undefined) delete process.env.DANI_DEX_HERMES_PATH;
    else process.env.DANI_DEX_HERMES_PATH = previousHermes;
    if (previousHermesHome === undefined) delete process.env.HERMES_HOME;
    else process.env.HERMES_HOME = previousHermesHome;
  }
}
