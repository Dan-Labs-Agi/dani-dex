import { createHash, createHmac, webcrypto } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import { decodeSignalServerMessage } from "@dani-dex/contracts/signal-protocol/decode";
import { createSlackWorkspaceKeyPair, openSlackWorkspaceGrant } from "@dani-dex/contracts/slack-workspace-grant";
import { build } from "esbuild";
import { convertV4MiniflareOptions, Miniflare, Response } from "miniflare";
import { afterAll, beforeAll, expect, it } from "vitest";

const ORIGIN = "https://auth.dani.danlab.dev";
const HOST = "host-one";
const HOST_API = `/v2/remote/hosts/${HOST}`;
const TEAM = "TTEST";
const APP = "ATEST";
const SECRET = "local-slack-signing-secret";
const NONCE = "local-slack-nonce-123";
const grant = { botToken: "xoxb-fake", botUserId: "UBOT", workspaceId: TEAM, workspaceName: "Local Slack", appId: APP };
let worker: Miniflare;
let oauthCalls = 0;

const sha256 = (value: string) => createHash("sha256").update(value).digest("base64url");

beforeAll(async () => {
  const output = await build({
    entryPoints: [fileURLToPath(new URL("index.ts", import.meta.url))],
    bundle: true,
    format: "esm",
    write: false,
  });
  const [bundle] = output.outputFiles;
  if (!bundle) throw new Error("Missing Worker bundle.");
  const signing = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  worker = new Miniflare(
    convertV4MiniflareOptions({
      workers: [
        {
          modules: [{ type: "ESModule", path: "worker.mjs", contents: bundle.text }],
          name: "dani-account",
          compatibilityDate: "2024-11-01",
          d1Databases: { DB: "local-account" },
          durableObjects: { SIGNAL: { className: "SignalRoom", useSQLite: true } },
          bindings: {
            REMOTE_TICKET_PRIVATE_JWK: JSON.stringify(await webcrypto.subtle.exportKey("jwk", signing.privateKey)),
            SLACK_CLIENT_ID: "test-client",
            SLACK_CLIENT_SECRET: "test-client-secret",
            SLACK_STATE_SECRET: "state-secret-for-local-testing-only",
            SLACK_SIGNING_SECRET: `${APP}:${SECRET}`,
          },
          outboundService: async (request) => {
            oauthCalls += 1;
            expect(request.url).toBe("https://slack.com/api/oauth.v2.access");
            const params = new URLSearchParams(await request.text());
            expect(params.get("code")).toBe("valid-code");
            expect(params.get("redirect_uri")).toBe(`${ORIGIN}/v2/slack/callback`);
            return Response.json({
              ok: true,
              token_type: "bot",
              access_token: grant.botToken,
              bot_user_id: grant.botUserId,
              app_id: APP,
              team: { id: TEAM, name: grant.workspaceName },
            });
          },
        },
      ],
    }),
  );
  const db = await worker.getD1Database("DB");
  const directory = join(import.meta.dirname, "../migrations");
  for (const filename of (await readdir(directory)).sort()) {
    const sql = await readFile(join(directory, filename), "utf8");
    await db.batch(
      sql
        .split(";")
        .map((statement) => statement.trim())
        .filter(Boolean)
        .map((statement) => db.prepare(statement)),
    );
  }
  for (const [user, host] of [
    ["owner", HOST],
    ["other", "host-two"],
  ]) {
    await db
      .prepare("INSERT INTO users (id, google_sub, email, created_at) VALUES (?, ?, ?, 1)")
      .bind(user, user, `${user}@example.test`)
      .run();
    await db
      .prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, 1, ?)")
      .bind(sha256(user), user, Math.floor(Date.now() / 1000) + 600)
      .run();
    await db
      .prepare(
        "INSERT INTO remote_hosts (host_id, user_id, name, membership_id, machine_token_hash, created_at) VALUES (?, ?, ?, ?, ?, 1)",
      )
      .bind(host, user, host, `membership-${host}`, sha256(`machine-${host}`))
      .run();
  }
}, 30_000);

afterAll(async () => worker?.dispose());

type SlackRequest =
  | { hostId: string; hostNonce: string; hostPublicKey: string; returnUrl?: string }
  | { machineToken: string; teamId?: string };

function post(path: string, body: SlackRequest, session?: string) {
  return worker.dispatchFetch(`${ORIGIN}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(session ? { Authorization: `Bearer ${session}` } : {}) },
    body: JSON.stringify(body),
  });
}

type SlackEvent =
  | { type: string; challenge: string }
  | { team_id: string; api_app_id: string; event_id?: string; event?: { type: string; text: string } };

function event(payload: SlackEvent, { secret = SECRET, age = 0, retry = false } = {}) {
  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000) - age);
  const signature = createHmac("sha256", secret).update(`v0:${timestamp}:${body}`).digest("hex");
  return worker.dispatchFetch(`${ORIGIN}/v1/slack/events`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-slack-request-timestamp": timestamp,
      "x-slack-signature": `v0=${signature}`,
      ...(retry ? { "x-slack-retry-num": "1", "x-slack-retry-reason": "http_timeout" } : {}),
    },
    body,
  });
}

it("rejects unauthorized Slack installs and invalid signatures before routing", async () => {
  const { publicKey } = await createSlackWorkspaceKeyPair();
  const input = { hostId: HOST, hostNonce: NONCE, hostPublicKey: publicKey };
  const unauthorized = await post("/v2/slack/authorize", input);
  expect(unauthorized.status).toBe(401);
  expect(await unauthorized.json()).toMatchObject({ error: { code: "unauthorized", message: expect.any(String) } });
  expect((await post("/v2/slack/authorize", input, "other")).status).toBe(403);
  expect((await post("/v2/slack/authorize", { ...input, returnUrl: "https://example.test/" }, "owner")).status).toBe(
    400,
  );
  const challenge = { type: "url_verification", challenge: "slack-challenge" };
  expect((await event(challenge, { secret: "wrong" })).status).toBe(401);
  expect((await event(challenge, { age: 301 })).status).toBe(401);
  expect(await (await event(challenge)).text()).toBe("slack-challenge");
  expect((await event({ team_id: TEAM, api_app_id: "AWRONG" })).status).toBe(401);
});

it("installs Slack, delivers signed events through the account Signal socket, and unlinks the route", async () => {
  const pair = await createSlackWorkspaceKeyPair();
  const authorize = await post(
    "/v2/slack/authorize",
    { hostId: HOST, hostNonce: NONCE, hostPublicKey: pair.publicKey },
    "owner",
  );
  expect(authorize.status).toBe(200);
  const install = await authorize.json();
  if (!isDynamicRecord(install) || typeof install.authorizeUrl !== "string") throw new Error("Missing OAuth URL.");
  const oauth = new URL(install.authorizeUrl);
  const callback = new URL(String(oauth.searchParams.get("redirect_uri")));
  callback.searchParams.set("code", "valid-code");
  const state = String(oauth.searchParams.get("state"));
  callback.searchParams.set("state", `${state}!`);
  expect((await worker.dispatchFetch(callback.href)).status).toBe(400);
  expect(oauthCalls).toBe(0);
  callback.searchParams.set("state", state);
  const completed = await worker.dispatchFetch(callback.href);
  expect(completed.status).toBe(200);
  const href = (await completed.text()).match(/href="(openbot:[^"]+)"/u)?.[1];
  const link = new URL(String(href).replaceAll("&amp;", "&"));
  expect(link.hostname).toBe("slack-workspace");
  expect(link.searchParams.get("nonce")).toBe(NONCE);
  expect(await openSlackWorkspaceGrant(pair.privateKey, NONCE, String(link.searchParams.get("grant")))).toEqual(grant);

  const machine = { machineToken: `machine-${HOST}` };
  expect((await post(`${HOST_API}/ingress-tickets`, machine)).status).toBe(405);
  expect((await post(`${HOST_API}/slack-route`, { machineToken: "wrong" })).status).toBe(401);
  const route = await (await post(`${HOST_API}/slack-route`, machine)).json();
  if (!isDynamicRecord(route) || typeof route.ticket !== "string") throw new Error("Missing Slack route ticket.");
  expect(route.teams).toEqual([TEAM]);
  const bootstrap = await (await post(`${HOST_API}/ticket`, machine)).json();
  if (!isDynamicRecord(bootstrap) || typeof bootstrap.ticket !== "string" || typeof bootstrap.signalUrl !== "string")
    throw new Error("Missing Signal ticket.");
  const { ticket, signalUrl } = bootstrap;
  const url = new URL(signalUrl);
  url.protocol = "https:";
  const payload = { api_app_id: APP, team_id: TEAM, event_id: "EvTEST", event: { type: "app_mention", text: "hello" } };
  expect((await event(payload)).status).toBe(503);

  const response = await worker.dispatchFetch(url.href, { headers: { upgrade: "websocket" } });
  expect(response.status).toBe(101);
  const socket = response.webSocket;
  if (!socket) throw new Error("Signal did not upgrade the request.");
  const next = () =>
    new Promise<ReturnType<typeof decodeSignalServerMessage>>((resolve) => {
      socket.addEventListener(
        "message",
        (message) => resolve(decodeSignalServerMessage(JSON.parse(String(message.data)))),
        {
          once: true,
        },
      );
    });
  try {
    socket.accept();
    const ready = next();
    socket.send(
      JSON.stringify({ type: "hello", version: 1, peer: "ingress", token: ticket, slackRoute: route.ticket }),
    );
    expect(await ready).toMatchObject({ type: "ready" });
    const delivery = next();
    const pending = event(payload, { retry: true });
    const frame = await delivery;
    expect(frame).toMatchObject({ type: "slack-delivery", teamId: TEAM, retryNum: 1, retryReason: "http_timeout" });
    if (frame?.type !== "slack-delivery") throw new Error("Signal did not deliver the Slack event.");
    expect(Buffer.from(frame.bodyBase64, "base64").toString()).toBe(JSON.stringify(payload));
    socket.send(JSON.stringify({ type: "slack-delivery-result", version: 1, requestId: frame.requestId, status: 200 }));
    expect((await pending).status).toBe(200);
    expect((await post(`${HOST_API}/slack-disconnect`, { ...machine, teamId: TEAM })).status).toBe(204);
    expect((await event(payload)).status).toBe(404);
    expect(await (await post(`${HOST_API}/slack-route`, machine)).json()).toMatchObject({ teams: [] });
  } finally {
    socket.close(1000, "done");
  }
}, 15_000);
