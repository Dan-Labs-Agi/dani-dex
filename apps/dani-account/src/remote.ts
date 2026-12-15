// biome-ignore-all lint/suspicious/noExplicitAny: untyped account service payloads, typed contracts pending
// biome-ignore-all lint/nursery/noUnsafeTypeAssertion: untyped account service payloads, typed contracts pending
// Remote pairing + remote desktop control plane for Dani Dex.
// Implements the contracts the existing client uses (mobile-connect, remote sessions,
// signal relay). Media and control run peer to peer over WebRTC; this only signals.
import { type DynamicRecord, isDynamicRecord } from "@openbot/contracts/runtime-values";
import { SIGNAL_PROTOCOL_VERSION, type SignalServerMessage } from "@openbot/contracts/signal-protocol/messages";
import { SLACK_ROUTE_AUDIENCE, SLACK_ROUTE_TTL_SECONDS } from "@openbot/contracts/signal-protocol/slack-route";
import { handleSlack, listSlackTeams, type SlackEnv, slackError, slackUnavailable } from "./slack";
import { SlackRelay } from "./slack-relay";
import { iceServers as turnIceServers } from "./turn";

export interface REnv extends SlackEnv {
  REMOTE_TICKET_PRIVATE_JWK: string;
  CF_TURN_KEY_ID?: string;
  CF_TURN_API_TOKEN?: string;
  TURN_STATIC_USERNAME?: string;
  TURN_STATIC_CREDENTIAL?: string;
  TELEGRAM_CLAIM_SECRET?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
}

const enc = new TextEncoder();
const TICKET_AUD = "openbot-remote";
const KID = "dani-remote-1";
const SESSION_MS = 12 * 60 * 60 * 1000;
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
const now = () => Math.floor(Date.now() / 1000);

async function claimTelegramCode(
  env: REnv,
  code: string,
  chatId: string,
  botId: string,
  title: string,
): Promise<{ hostName: string } | null> {
  const ch = await sha256(code);
  const row = await env.DB.prepare("SELECT * FROM telegram_codes WHERE code_hash=?").bind(ch).first<any>();
  if (!row || row.expires_at < now()) return null;
  await env.DB.prepare("DELETE FROM telegram_codes WHERE code_hash=?").bind(ch).run();
  await env.DB.prepare(
    "INSERT OR REPLACE INTO telegram_chats(host_id,chat_id,bot_id,user_id,title,linked_at) VALUES(?,?,?,?,?,?)",
  )
    .bind(row.host_id, chatId, botId, row.user_id, title, now())
    .run();
  const h = await env.DB.prepare("SELECT name FROM remote_hosts WHERE host_id=?").bind(row.host_id).first<any>();
  return { hostName: h?.name ?? "your computer" };
}

function b64u(buf: ArrayBuffer | Uint8Array): string {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const c of b) s += String.fromCharCode(c);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function unb64u(s: string): Uint8Array<ArrayBuffer> {
  const t = s.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(t + "=".repeat((4 - (t.length % 4)) % 4)), (c) => c.charCodeAt(0));
}
export async function sha256(s: string): Promise<string> {
  return b64u(await crypto.subtle.digest("SHA-256", enc.encode(s)));
}
const rand = (n = 32) => b64u(crypto.getRandomValues(new Uint8Array(n)));

async function privKey(env: { REMOTE_TICKET_PRIVATE_JWK: string }) {
  return crypto.subtle.importKey(
    "jwk",
    JSON.parse(env.REMOTE_TICKET_PRIVATE_JWK),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
}
function publicJwk(env: { REMOTE_TICKET_PRIVATE_JWK: string }) {
  const { d: _d, key_ops: _k, ext: _e, ...pub } = JSON.parse(env.REMOTE_TICKET_PRIVATE_JWK);
  return { ...pub, kid: KID, alg: "ES256", use: "sig" };
}
async function pubKey(env: { REMOTE_TICKET_PRIVATE_JWK: string }) {
  const { kid: _kid, alg: _alg, use: _use, ...jwk } = publicJwk(env);
  return crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
}
export async function signJwt(
  env: REnv,
  claims: { [key: string]: unknown },
  ttlSec: number,
  audience = TICKET_AUD,
): Promise<{ jwt: string; exp: number }> {
  const iat = now();
  const exp = iat + ttlSec;
  const head = b64u(enc.encode(JSON.stringify({ alg: "ES256", typ: "JWT", kid: KID })));
  const body = b64u(enc.encode(JSON.stringify({ ...claims, aud: audience, jti: crypto.randomUUID(), iat, exp })));
  const sig = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    await privKey(env),
    enc.encode(`${head}.${body}`),
  );
  return { jwt: `${head}.${body}.${b64u(sig)}`, exp };
}
export async function verifyJwt(
  env: { REMOTE_TICKET_PRIVATE_JWK: string },
  token: string,
  audience = TICKET_AUD,
): Promise<Record<string, any> | null> {
  const [h, b, s, extra] = token.split(".");
  if (!h || !b || !s || extra !== undefined) return null;
  try {
    const ok = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      await pubKey(env),
      unb64u(s),
      enc.encode(`${h}.${b}`),
    );
    if (!ok) return null;
    const c = JSON.parse(new TextDecoder().decode(unb64u(b)));
    if (c.aud !== audience || typeof c.exp !== "number" || c.exp <= now()) return null;
    return c;
  } catch {
    return null;
  }
}

const userView = (u: any) => ({
  id: u.id,
  email: u.email,
  name: u.name ?? null,
  avatarUrl: null,
  analyticsEnabled: null,
});
async function getUser(env: REnv, uid: string) {
  return env.DB.prepare("SELECT id,email,name FROM users WHERE id=?").bind(uid).first();
}
const HOST_ID = /^[A-Za-z0-9-]{1,128}$/;

async function hostByMachineToken(env: REnv, hostId: string, token: unknown) {
  if (typeof token !== "string") return null;
  const h = await env.DB.prepare("SELECT * FROM remote_hosts WHERE host_id=?").bind(hostId.toLowerCase()).first<any>();
  if (!h?.machine_token_hash || h.machine_token_hash !== (await sha256(token))) return null;
  return h;
}
const remoteError = (status: number, code: string, message: string) => json({ error: { code, message } }, status);

export async function sessionAccess(
  env: { DB: D1Database },
  hostId: string,
  uid: string,
): Promise<{ membershipId: string; role: "owner" | "admin" | "member" } | null> {
  const host = await env.DB.prepare("SELECT user_id, membership_id FROM remote_hosts WHERE host_id=?")
    .bind(hostId)
    .first<any>();
  if (!host) return null;
  if (host.user_id === uid) return { membershipId: host.membership_id, role: "owner" };
  const member = await env.DB.prepare(
    "SELECT membership_id, role FROM remote_members WHERE host_id=? AND user_id=? AND status='active'",
  )
    .bind(hostId, uid)
    .first<any>()
    .catch(() => null);
  if (!member || (member.role !== "admin" && member.role !== "member")) return null;
  return { membershipId: member.membership_id, role: member.role };
}

const signalUrl = (hostId: string) =>
  `wss://auth.dani.danlab.dev/v1/signal?host=${encodeURIComponent(hostId.toLowerCase())}`;

// auth: result of authUser (null when unauthenticated). sessionToken: raw bearer.
export async function handleRemote(
  req: Request,
  env: REnv,
  url: URL,
  uid: string | null,
  bearer: string,
): Promise<Response | null> {
  const slackResponse = await handleSlack(req, env, url, uid);
  if (slackResponse) return slackResponse;
  const p = url.pathname;
  const m = req.method;
  const body = async (): Promise<any> => {
    try {
      return await req.json();
    } catch {
      return {};
    }
  };

  if (p === "/.well-known/jwks.json") return json({ keys: [publicJwk(env)] });

  if (p === "/v1/signal") {
    const host = (url.searchParams.get("host") || "").toLowerCase();
    if (!HOST_ID.test(host)) return json({ error: "bad_host" }, 400);
    return env.SIGNAL.get(env.SIGNAL.idFromName(host)).fetch(req);
  }

  if (m === "POST" && /^\/v2\/remote\/hosts\/[A-Za-z0-9-]{1,128}\/ingress-tickets\/?$/u.test(p))
    return new Response(null, { status: 405 });

  const slack = p.match(/^\/v2\/remote\/hosts\/([a-zA-Z0-9-]{1,128})\/(slack-route|slack-disconnect)\/?$/u);
  if (slack && m === "POST") {
    try {
      const input = await req.json().catch(() => null);
      if (!isDynamicRecord(input)) return slackError(400, "invalid_slack_request", "The Slack request is invalid.");
      const host = await hostByMachineToken(env, slack[1], input.machineToken);
      if (!host) return slackError(401, "unauthorized", "The server credential is not valid.");
      const hostId = host.host_id;
      if (typeof hostId !== "string") return slackUnavailable();
      if (slack[2] === "slack-route") {
        const teams = await listSlackTeams(env.DB, hostId);
        const { jwt } = await signJwt(env, { hid: hostId, teams }, SLACK_ROUTE_TTL_SECONDS, SLACK_ROUTE_AUDIENCE);
        return json({ ticket: jwt, teams: teams.map(({ id }) => id) });
      }
      if (typeof input.teamId !== "string" || !/^[A-Z0-9]{1,32}$/u.test(input.teamId))
        return slackError(400, "invalid_slack_request", "The Slack workspace is not valid.");
      await env.DB.prepare("DELETE FROM slack_workspace_routes WHERE host_id = ? AND team_id = ?")
        .bind(hostId, input.teamId)
        .run();
      return new Response(null, { status: 204 });
    } catch {
      return slackUnavailable();
    }
  }

  // Unauthenticated, ticket based.
  if (p === "/v1/mobile-auth/redeem" && m === "POST") {
    const b = await body();
    const th = typeof b.ticket === "string" ? await sha256(b.ticket) : "";
    let t = await env.DB.prepare("SELECT * FROM mobile_tickets WHERE ticket_hash=?").bind(th).first<any>();
    let permanent = false;
    if (!t) {
      t = await env.DB.prepare("SELECT * FROM mobile_links WHERE link_hash=?").bind(th).first<any>();
      permanent = t !== null && t !== undefined;
    }
    if (!t || (!permanent && t.expires_at < now()))
      return json({ error: "ticket_expired", message: "This code expired. Show a new one on your computer." }, 400);
    if (!permanent) await env.DB.prepare("DELETE FROM mobile_tickets WHERE ticket_hash=?").bind(th).run();
    const token = rand(32);
    const hash = await sha256(token);
    await env.DB.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)")
      .bind(hash, t.user_id, now(), now() + 60 * 60 * 24 * 90)
      .run();
    const name = typeof b.deviceName === "string" ? b.deviceName.slice(0, 80) : "Phone";
    await env.DB.prepare(
      "INSERT INTO account_sessions(id,user_id,token_hash,name,kind,platform,host_id,created_at,last_active) VALUES(?,?,?,?,?,?,?,?,?)",
    )
      .bind(
        crypto.randomUUID(),
        t.user_id,
        hash,
        name,
        "mobile",
        typeof b.platform === "string" ? b.platform : "unknown",
        t.host_id,
        now() * 1000,
        now() * 1000,
      )
      .run();
    return json({
      sessionToken: token,
      user: userView(await getUser(env, t.user_id)),
      host: { hostId: t.host_id, fingerprint: t.fingerprint },
    });
  }
  // Telegram: the app asks for a code, the user sends it to the bot, the bot claims it here.
  if (p === "/v1/telegram/claim" && m === "POST") {
    const secret = env.TELEGRAM_CLAIM_SECRET || "";
    if (!secret || bearer !== secret) return json({ error: "unauthorized" }, 401);
    const b = await body();
    if (typeof b.code !== "string" || !/^[A-Za-z0-9_-]{32,64}$/.test(b.code))
      return json({ error: "invalid_code" }, 400);
    if (typeof b.chatId !== "string" || !/^-?[0-9]{1,20}$/.test(b.chatId)) return json({ error: "invalid_chat" }, 400);
    const botId = typeof b.botId === "string" && /^[0-9]{1,20}$/.test(b.botId) ? b.botId : "0";
    const title = typeof b.title === "string" && b.title.trim() ? b.title.trim().slice(0, 80) : b.chatId;
    const claimed = await claimTelegramCode(env, b.code, b.chatId, botId, title);
    if (!claimed) return json({ error: "code_expired" }, 400);
    return json({ ok: true, hostName: claimed.hostName });
  }
  // Telegram webhook for the Dani Dex bot: the user sends the code from the app, the bot links the chat.
  if (p === "/v1/telegram/webhook" && m === "POST") {
    const secret = env.TELEGRAM_WEBHOOK_SECRET || "";
    const token = env.TELEGRAM_BOT_TOKEN || "";
    if (!secret || !token || req.headers.get("x-telegram-bot-api-secret-token") !== secret)
      return json({ error: "unauthorized" }, 401);
    const update = await body();
    const msg = update.message;
    const chatId = msg?.chat?.id !== undefined ? String(msg.chat.id) : "";
    const text = typeof msg?.text === "string" ? msg.text.trim() : "";
    if (!chatId || !text) return json({ ok: true });
    const code = text.replace(/^\/start(@\w+)?\s*/i, "").trim();
    let reply = "Open Dani Dex on your computer, go to Settings, and copy your Telegram code. Then send it here.";
    if (/^[A-Za-z0-9_-]{32,64}$/.test(code)) {
      const title = String(msg.chat.title || msg.chat.username || msg.from?.first_name || chatId).slice(0, 80);
      const claimed = await claimTelegramCode(env, code, chatId, token.split(":")[0] || "0", title);
      reply = claimed
        ? `Linked to ${claimed.hostName}. You can message your agents here now.`
        : "That code expired or was already used. Get a new one in Dani Dex and send it again.";
    }
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: reply }),
    });
    return json({ ok: true });
  }
  const tg = p.match(/^\/v2\/remote\/hosts\/([^/]+)\/(telegram-link|telegram-route|telegram-disconnect)\/?$/);
  if (tg && m === "POST") {
    const b = await body();
    const h = await hostByMachineToken(env, decodeURIComponent(tg[1]), b.machineToken);
    if (!h) return json({ error: "unauthorized" }, 401);
    if (tg[2] === "telegram-link") {
      const code = rand(32);
      await env.DB.prepare("DELETE FROM telegram_codes WHERE host_id=? OR expires_at<?").bind(h.host_id, now()).run();
      await env.DB.prepare("INSERT INTO telegram_codes(code_hash,host_id,user_id,expires_at) VALUES(?,?,?,?)")
        .bind(await sha256(code), h.host_id, h.user_id, now() + 15 * 60)
        .run();
      return json({ botUsername: "danidexbot", code });
    }
    if (tg[2] === "telegram-disconnect") {
      if (typeof b.chatId === "string")
        await env.DB.prepare("DELETE FROM telegram_chats WHERE host_id=? AND chat_id=?")
          .bind(h.host_id, b.chatId)
          .run();
      return json({ ok: true });
    }
    const rows = (
      await env.DB.prepare("SELECT chat_id,bot_id,linked_at FROM telegram_chats WHERE host_id=?")
        .bind(h.host_id)
        .all<any>()
    ).results;
    const chats = rows.map((c: any) => ({ id: c.chat_id, botId: c.bot_id, linkedAt: c.linked_at }));
    const { jwt, exp } = await signJwt(env, { hid: h.host_id, chats }, 300);
    return json({
      ticket: jwt,
      expiresAt: exp * 1000,
      chats: chats.map((c: any) => `${c.botId}:${c.id}:${c.linkedAt}`),
    });
  }
  let r = p.match(/^\/v2\/remote\/hosts\/([^/]+)\/(ticket|signal-homes)\/?$/);
  if (r && m === "POST") {
    const b = await body();
    const h = await hostByMachineToken(env, decodeURIComponent(r[1]), b.machineToken);
    if (!h) return json({ error: "unauthorized" }, 401);
    if (r[2] === "signal-homes") return json({ homes: [{ id: "a", url: signalUrl(h.host_id) }] });
    const exp = Date.now() + SESSION_MS;
    const { jwt, exp: e } = await signJwt(
      env,
      {
        sessionId: `host-${h.host_id}`,
        hostId: h.host_id,
        userId: h.user_id,
        membershipId: h.membership_id,
        role: "host",
        authEpoch: h.auth_epoch,
        protocolMinimum: 2,
        protocolMaximum: 2,
        sessionExpiresAt: Math.floor(exp / 1000),
      },
      180,
    );
    return json({ ticket: jwt, expiresAt: e * 1000, signalUrl: signalUrl(h.host_id) });
  }

  if (!uid) return null; // caller returns 401

  if (p === "/v1/mobile-auth/ticket") {
    if (m === "POST") {
      const b = await body();
      const host = b.host;
      if (!host || !HOST_ID.test(host.hostId || "") || !/^[A-Za-z0-9_-]{43}$/.test(host.fingerprint || ""))
        return json({ error: "bad_host" }, 400);
      const ticket = rand(32);
      const expires = now() + 300;
      await env.DB.prepare("DELETE FROM mobile_tickets WHERE user_id=? AND host_id=?").bind(uid, host.hostId).run();
      await env.DB.prepare(
        "INSERT INTO mobile_tickets(ticket_hash,user_id,host_id,fingerprint,expires_at) VALUES(?,?,?,?,?)",
      )
        .bind(await sha256(ticket), uid, host.hostId, host.fingerprint, expires)
        .run();
      return json({ ticket, expiresAt: expires * 1000 });
    }
    if (m === "DELETE") {
      await env.DB.prepare("DELETE FROM mobile_tickets WHERE user_id=? AND host_id=?")
        .bind(uid, url.searchParams.get("host") || "")
        .run();
      return json({ ok: true });
    }
  }
  if (p === "/v1/mobile-auth/link") {
    if (m === "POST") {
      const b = await body();
      const host = b.host;
      if (!host || !HOST_ID.test(host.hostId || "") || !/^[A-Za-z0-9_-]{43}$/.test(host.fingerprint || ""))
        return json({ error: "bad_host" }, 400);
      const link = rand(32);
      await env.DB.prepare("DELETE FROM mobile_links WHERE user_id=? AND host_id=?").bind(uid, host.hostId).run();
      await env.DB.prepare(
        "INSERT INTO mobile_links(link_hash,user_id,host_id,fingerprint,created_at) VALUES(?,?,?,?,?)",
      )
        .bind(await sha256(link), uid, host.hostId, host.fingerprint, now())
        .run();
      return json({ link, createdAt: now() * 1000 });
    }
    if (m === "DELETE") {
      await env.DB.prepare("DELETE FROM mobile_links WHERE user_id=? AND host_id=?")
        .bind(uid, url.searchParams.get("host") || "")
        .run();
      return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
    }
  }
  if (p === "/v1/mobile-auth/session") {
    if (m === "GET") return json(userView(await getUser(env, uid)));
    if (m === "DELETE") {
      const h = await sha256(bearer);
      await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(h).run();
      await env.DB.prepare("DELETE FROM account_sessions WHERE token_hash=?").bind(h).run();
      return json({ ok: true });
    }
  }
  if (p === "/v1/mobile-auth/devices" && m === "GET" && url.searchParams.get("includeDesktop") !== "true") {
    const hostParam = (url.searchParams.get("host") || "").toLowerCase();
    const mobile = await env.DB.prepare(
      "SELECT id,name,platform,created_at,last_active FROM account_sessions WHERE user_id=? AND kind='mobile' AND (?='' OR host_id=?) ORDER BY created_at",
    )
      .bind(uid, hostParam, hostParam)
      .all<any>();
    return json({
      devices: mobile.results.map((s) => ({
        sessionId: s.id,
        name: s.name,
        platform: s.platform === "ios" || s.platform === "android" ? s.platform : "unknown",
        connectedAt: s.created_at,
        lastActiveAt: s.last_active,
        via: "code",
      })),
    });
  }
  if (p === "/v1/mobile-auth/devices" && m === "GET") {
    const cur = await sha256(bearer);
    const rs = await env.DB.prepare(
      "SELECT id,name,kind,token_hash,created_at,last_active FROM account_sessions WHERE user_id=? ORDER BY created_at",
    )
      .bind(uid)
      .all<any>();
    return json({
      sessions: rs.results.map((s) => ({
        sessionId: s.id,
        name: s.name,
        kind: s.kind,
        current: s.token_hash === cur,
        connectedAt: s.created_at,
        lastActiveAt: s.last_active,
      })),
    });
  }
  r = p.match(/^\/v1\/mobile-auth\/devices\/([^/]+)$/);
  if (r && m === "DELETE") {
    const s = await env.DB.prepare("SELECT token_hash FROM account_sessions WHERE id=? AND user_id=?")
      .bind(r[1], uid)
      .first<any>();
    if (s) {
      await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(s.token_hash).run();
      await env.DB.prepare("DELETE FROM account_sessions WHERE id=?").bind(r[1]).run();
    }
    return json({ ok: true });
  }

  if (p === "/v2/remote/hosts/register" && m === "POST") {
    const b = await body();
    if (!HOST_ID.test(b.hostId || "") || typeof b.name !== "string" || typeof b.ownerMembershipId !== "string")
      return json({ error: "invalid" }, 400);
    const id = b.hostId.toLowerCase();
    const cur = await env.DB.prepare("SELECT * FROM remote_hosts WHERE host_id=?").bind(id).first<any>();
    if (cur && cur.user_id !== uid) return json({ error: "host_owned_by_another_account" }, 403);
    let machineToken: string | null = null;
    let hash: string | null = cur?.machine_token_hash ?? null;
    if (!cur || b.rotateCredential) {
      machineToken = rand(32);
      hash = await sha256(machineToken);
    } else if (!(await hostByMachineToken(env, id, b.machineToken))) {
      machineToken = rand(32);
      hash = await sha256(machineToken);
    }
    await env.DB.prepare(
      "INSERT INTO remote_hosts(host_id,user_id,name,membership_id,device_public_key,auth_epoch,machine_token_hash,created_at) VALUES(?,?,?,?,?,1,?,?) ON CONFLICT(host_id) DO UPDATE SET name=excluded.name,device_public_key=COALESCE(excluded.device_public_key,remote_hosts.device_public_key),machine_token_hash=excluded.machine_token_hash",
    )
      .bind(
        id,
        uid,
        b.name.slice(0, 120),
        cur?.membership_id ?? b.ownerMembershipId,
        b.devicePublicKey ?? null,
        hash,
        now(),
      )
      .run();
    return json({
      hostId: id,
      name: b.name,
      membershipId: cur?.membership_id ?? b.ownerMembershipId,
      authEpoch: 1,
      machineToken,
    });
  }
  if ((p === "/v2/remote/hosts" || p === "/v2/remote/hosts/") && m === "GET") {
    const rs = await env.DB.prepare("SELECT * FROM remote_hosts WHERE user_id=?").bind(uid).all<any>();
    const joined = await env.DB.prepare(
      "SELECT h.*, m.membership_id AS mid, m.role AS mrole FROM remote_members m JOIN remote_hosts h ON h.host_id=m.host_id WHERE m.user_id=? AND m.status='active'",
    )
      .bind(uid)
      .all<any>()
      .catch(() => ({ results: [] as any[] }));
    const view = (h: any, membershipId: string, role: string) => ({
      hostId: h.host_id,
      name: h.name,
      logoKey: null,
      devicePublicKey: h.device_public_key,
      authEpoch: h.auth_epoch,
      membershipId,
      role,
    });
    return json({
      hosts: [
        ...rs.results.map((h) => view(h, h.membership_id, "owner")),
        ...joined.results.map((h) => view(h, h.mid, h.mrole)),
      ],
    });
  }
  r = p.match(/^\/v2\/remote\/hosts\/([^/]+)\/key-handover$/);
  if (r && m === "POST") return json({ ok: true });

  if ((p === "/v2/remote/sessions" || p === "/v2/remote/sessions/") && m === "POST") {
    const b = await body();
    const hostId = String(b.hostId || "").toLowerCase();
    if (!(await sessionAccess(env, hostId, uid)))
      return remoteError(404, "host_not_found", "This server is not available to you.");
    const id = crypto.randomUUID();
    const exp = Date.now() + SESSION_MS;
    await env.DB.prepare("INSERT INTO remote_sessions(id,host_id,user_id,expires_at) VALUES(?,?,?,?)")
      .bind(id, hostId, uid, exp)
      .run();
    return json({ sessionId: id, hostId, expiresAt: exp });
  }
  r = p.match(/^\/v2\/remote\/sessions\/([^/]+)\/(ticket|end)\/?$/);
  if (r && m === "POST") {
    const s = await env.DB.prepare(
      "SELECT rs.*,h.auth_epoch FROM remote_sessions rs JOIN remote_hosts h ON h.host_id=rs.host_id WHERE rs.id=? AND rs.user_id=?",
    )
      .bind(r[1], uid)
      .first<any>();
    if (!s) return remoteError(404, "session_not_found", "The remote session was not found.");
    if (r[2] === "end") {
      await env.DB.prepare("UPDATE remote_sessions SET ended=1 WHERE id=?").bind(s.id).run();
      return json({ ok: true });
    }
    if (s.ended || s.expires_at < Date.now())
      return remoteError(403, "session_inactive", "The remote session is not active.");
    const access = await sessionAccess(env, s.host_id, uid);
    if (!access) return remoteError(403, "membership_inactive", "You no longer have access to this server.");
    const b = await body();
    if (typeof b.clientPublicKey !== "string" || !b.clientPublicKey)
      return remoteError(400, "client_public_key_required", "The client public key is required.");
    const { jwt, exp } = await signJwt(
      env,
      {
        sessionId: s.id,
        hostId: s.host_id,
        userId: uid,
        membershipId: access.membershipId,
        role: access.role,
        authEpoch: s.auth_epoch,
        protocolMinimum: 2,
        protocolMaximum: 2,
        sessionExpiresAt: Math.floor(s.expires_at / 1000),
        clientPublicKey: b.clientPublicKey,
      },
      180,
    );
    return json({ ticket: jwt, expiresAt: exp * 1000, signalUrl: signalUrl(s.host_id) });
  }
  return null;
}

// ---- Signal relay: one Durable Object per host ----
type Peer = { ws: WebSocket; connectionId: string | null; claims: Record<string, any> };
type SocketState =
  | { role: "unauthenticated"; url: string }
  | { role: "ingress"; hostId: string; epoch: number; teams: unknown[] }
  | { role: "host"; claims: Record<string, any>; connectedAt: number }
  | { role: "client"; cid: string; claims: Record<string, any>; waiting: boolean; connectedAt: number };

type ClientSocket = { ws: WebSocket; cid: string; claims: Record<string, any>; waiting: boolean };

/**
 * Signals remote sessions between a host machine and its clients.
 *
 * The room keeps no state of its own between events: every socket carries its role, claims and connection id in
 * its attachment. That is what lets the room hibernate while sockets stay open. A room that held its peers in
 * instance fields could never hibernate, so an idle room billed compute duration around the clock and took the
 * account past the free plan's 13,000 GB-s/day limit, which is why remote sessions failed for everyone while the
 * desktop app, which connects only when used, looked fine.
 */
export class SignalRoom {
  readonly #slack = new SlackRelay();
  constructor(
    readonly ctx: DurableObjectState,
    readonly env: REnv,
  ) {}

  #state(ws: WebSocket): SocketState | null {
    const attachment = ws.deserializeAttachment();
    if (!isDynamicRecord(attachment) || typeof attachment.role !== "string") return null;
    return attachment as SocketState;
  }

  #remember(ws: WebSocket, state: SocketState): void {
    ws.serializeAttachment(state);
  }

  #host(): WebSocket | null {
    let found: WebSocket | null = null;
    let newest = -1;
    for (const ws of this.ctx.getWebSockets()) {
      const state = this.#state(ws);
      if (state?.role !== "host") continue;
      if (state.connectedAt > newest) {
        newest = state.connectedAt;
        found = ws;
      }
    }
    return found;
  }

  #clients(): ClientSocket[] {
    const clients: ClientSocket[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      const state = this.#state(ws);
      if (state?.role !== "client") continue;
      clients.push({ ws, cid: state.cid, claims: state.claims, waiting: state.waiting });
    }
    return clients;
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/internal/slack" && req.method === "POST") {
      this.#reconnectSlack();
      return this.#slack.deliver(req, url);
    }
    if (req.headers.get("upgrade") !== "websocket") return new Response("expected websocket", { status: 426 });
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    this.#remember(server, { role: "unauthenticated", url: req.url });
    return new Response(null, { status: 101, webSocket: client });
  }

  /** The relay keeps its peer socket in memory, so a room that woke from hibernation has to hand it back. */
  #reconnectSlack(): void {
    for (const ws of this.ctx.getWebSockets()) {
      const state = this.#state(ws);
      if (state?.role !== "ingress") continue;
      if (this.#slack.has(ws)) return;
      this.#slack.connect({ socket: ws, hostId: state.hostId, epoch: state.epoch, teams: state.teams as any });
      return;
    }
  }

  async webSocketMessage(ws: WebSocket, data: unknown): Promise<void> {
    if (typeof data !== "string" || data.length > 64 * 1024) return;
    let msg: any;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    if (!isDynamicRecord(msg)) return;
    const state = this.#state(ws);
    if (!state) return;
    if (state.role === "ingress") {
      this.#slack.receive(ws, msg);
      return;
    }
    const url = new URL(state.role === "unauthenticated" ? state.url : "https://signal.invalid/");
    if (msg.type === "hello" && msg.peer === "ingress") {
      if (state.role !== "unauthenticated") return;
      try {
        const ready = await this.#authenticateSlackIngress(url, msg);
        if (!ready || ws.readyState !== 1) {
          ws.close(1008, "auth");
          return;
        }
        this.#remember(ws, { role: "ingress", hostId: ready.hostId, epoch: ready.epoch, teams: ready.teams });
        this.#slack.connect({ socket: ws, hostId: ready.hostId, epoch: ready.epoch, teams: ready.teams });
        const frame: SignalServerMessage = {
          type: "ready",
          version: SIGNAL_PROTOCOL_VERSION,
          connectionId: null,
          resumeToken: ready.resumeToken,
          iceServers: [],
          capabilities: [],
        };
        ws.send(JSON.stringify(frame));
      } catch {
        this.#slack.disconnect(ws);
        ws.close(1011, "unavailable");
      }
      return;
    }
    if (msg.type === "hello") {
      if (msg.peer !== "host" && msg.peer !== "client") return;
      const c = await verifyJwt(this.env, String(msg.token || ""));
      if (!c || (msg.peer === "host") !== (c.role === "host")) {
        this.err(ws, "authentication_required", "Invalid or expired ticket.");
        ws.close(1008, "auth");
        return;
      }
      const resume = (await signJwt(this.env, { ...c, cid: c.cid }, 600)).jwt;
      const ice = await turnIceServers(this.env);
      if (msg.peer === "host") {
        const previous = this.#host();
        if (previous && previous !== ws) previous.close(1000, "replaced");
        this.#remember(ws, { role: "host", claims: c, connectedAt: Date.now() });
        ws.send(
          JSON.stringify({
            type: "ready",
            version: 1,
            connectionId: null,
            resumeToken: resume,
            iceServers: ice,
            capabilities: [],
            reconnectGraceMs: 30000,
          }),
        );
        for (const waiting of this.#clients().filter((client) => client.waiting)) {
          await this.announce(waiting);
          this.#remember(waiting.ws, {
            role: "client",
            cid: waiting.cid,
            claims: waiting.claims,
            waiting: false,
            connectedAt: Date.now(),
          });
        }
        return;
      }
      const cid = c.cid ?? crypto.randomUUID();
      const host = this.#host();
      if (!host) {
        if (msg.waitForHost) {
          this.#remember(ws, { role: "client", cid, claims: c, waiting: true, connectedAt: Date.now() });
          ws.send(
            JSON.stringify({
              type: "host-waiting",
              version: 1,
              resumeToken: (await signJwt(this.env, { ...c, cid }, 600)).jwt,
            }),
          );
        } else {
          this.err(ws, "host_unavailable", "The computer is offline.");
          ws.close(1000, "no host");
        }
        return;
      }
      this.#remember(ws, { role: "client", cid, claims: c, waiting: false, connectedAt: Date.now() });
      ws.send(
        JSON.stringify({
          type: "ready",
          version: 1,
          connectionId: cid,
          resumeToken: (await signJwt(this.env, { ...c, cid }, 600)).jwt,
          iceServers: ice,
          reconnectGraceMs: 600000,
        }),
      );
      await this.announce({ ws, cid, claims: c, waiting: false });
      return;
    }
    if (state.role === "unauthenticated") {
      this.err(ws, "authentication_required", "Say hello first.");
      return;
    }
    if (state.role !== "host" && state.role !== "client") return;
    if (msg.type === "turn-refresh") {
      ws.send(
        JSON.stringify({
          type: "ready",
          version: 1,
          connectionId: state.role === "client" ? state.cid : null,
          resumeToken: (await signJwt(this.env, { ...state.claims, cid: state.role === "client" ? state.cid : null }, 600)).jwt,
          iceServers: await turnIceServers(this.env),
        }),
      );
      return;
    }
    const relay = ["offer", "answer", "ice-candidate", "ice-restart", "disconnect"];
    if (typeof msg.type !== "string" || !relay.includes(msg.type)) return;
    if (state.role === "client") {
      const host = this.#host();
      host?.send(JSON.stringify({ ...msg, connectionId: state.cid }));
      return;
    }
    if (typeof msg.connectionId !== "string") return;
    const target = this.#clients().find((client) => client.cid === msg.connectionId);
    target?.ws.send(JSON.stringify(msg));
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.#forget(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.#forget(ws);
  }

  #forget(ws: WebSocket): void {
    const state = this.#state(ws);
    this.#slack.disconnect(ws);
    if (!state || state.role === "unauthenticated" || state.role === "ingress") return;
    if (state.role === "host") return;
    this.#host()?.send(JSON.stringify({ type: "disconnect", version: 1, connectionId: state.cid }));
  }

  async #authenticateSlackIngress(url: URL, hello: DynamicRecord) {
    const hostId = url.searchParams.get("host")?.toLowerCase();
    if (
      !hostId ||
      hello.version !== SIGNAL_PROTOCOL_VERSION ||
      typeof hello.token !== "string" ||
      typeof hello.slackRoute !== "string"
    )
      return null;
    const host = await verifyJwt(this.env, hello.token);
    if (host?.role !== "host" || host.hostId !== hostId) return null;
    const route = await verifyJwt(this.env, hello.slackRoute, SLACK_ROUTE_AUDIENCE);
    if (!route || route.hid !== hostId || !Array.isArray(route.teams)) return null;
    const current = await this.env.DB.prepare("SELECT user_id, auth_epoch FROM remote_hosts WHERE host_id = ?")
      .bind(hostId)
      .first<{ user_id: string; auth_epoch: number }>();
    if (!current || current.user_id !== host.userId || current.auth_epoch !== host.authEpoch) return null;
    const linkedTeams: unknown[] = route.teams;
    const teams = (await listSlackTeams(this.env.DB, hostId)).filter((team) =>
      linkedTeams.some(
        (linked) =>
          isDynamicRecord(linked) &&
          linked.id === team.id &&
          linked.appId === team.appId &&
          linked.linkedAt === team.linkedAt,
      ),
    );
    const { jwt: resumeToken } = await signJwt(this.env, host, 600);
    return { hostId, epoch: current.auth_epoch, teams, resumeToken };
  }
  err(ws: WebSocket, code: string, message: string) {
    ws.send(JSON.stringify({ type: "error", version: 1, code, message }));
  }
  async announce(c: ClientSocket) {
    this.#host()?.send(
      JSON.stringify({
        type: "peer-ready",
        version: 1,
        connectionId: c.cid,
        sessionId: c.claims.sessionId,
        userId: c.claims.userId,
        membershipId: c.claims.membershipId,
        role: c.claims.role,
        sessionExpiresAt: c.claims.sessionExpiresAt,
        resumed: false,
      }),
    );
    if (c.waiting)
      c.ws.send(
        JSON.stringify({
          type: "ready",
          version: 1,
          connectionId: c.cid,
          resumeToken: (await signJwt(this.env, { ...c.claims, cid: c.cid }, 600)).jwt,
          iceServers: await turnIceServers(this.env),
        }),
      );
  }
}
