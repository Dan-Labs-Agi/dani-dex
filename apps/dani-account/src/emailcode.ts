// biome-ignore-all lint/suspicious/noExplicitAny: untyped account service payloads, typed contracts pending
// biome-ignore-all lint/nursery/noUnsafeTypeAssertion: untyped account service payloads, typed contracts pending
// Email-code sign-in. The desktop and mobile apps already speak this protocol:
// POST /v1/auth/email/start -> { challengeId, expiresAt, resendAt }
// POST /v1/auth/email/verify -> { sessionToken, user }
export interface EmailEnv {
  DB: D1Database;
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  RESEND_API_URL?: string;
  STATE_SECRET: string;
}
type Json = (b: unknown, s?: number) => Response;
type Err = (s: number, c: string, m: string) => Response;

import { inferOrganizationFromEmail } from "@dani-dex/contracts/google-profile";
import { recordReferral } from "./referrals";

const enc = new TextEncoder();
const now = () => Math.floor(Date.now() / 1000);
const CODE_TTL = 600;
const RESEND_GAP = 45;
const MAX_ATTEMPTS = 5;
const SESSION_TTL = 60 * 60 * 24 * 90;

function b64url(u: Uint8Array): string {
  let s = "";
  for (const c of u) s += String.fromCharCode(c);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function hashCode(env: EmailEnv, id: string, code: string): Promise<string> {
  const k = await crypto.subtle.importKey(
    "raw",
    enc.encode(env.STATE_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(`${id}:${code}`))));
}
async function sha256(s: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s))));
}
// The desktop and mobile apps ask for 8 characters from this alphabet (no 0, 1, O or I).
const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const CODE_LENGTH = 8;
function emailCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join("");
}
const validEmail = (e: string) => e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

function mailHtml(code: string): string {
  const logo = "https://auth.dani.danlab.dev/brand/chief.png";
  return `<div style="background:#0b0b0f;padding:32px 16px"><div style="font-family:Arial,sans-serif;max-width:420px;margin:0 auto;padding:28px;background:#15151c;border-radius:16px;color:#f2f2f2;text-align:center"><img src="${logo}" alt="Dani Dex" width="96" style="display:block;margin:0 auto 16px"><h2 style="margin:0 0 8px;font-size:20px">Your Dani Dex sign-in code</h2><p style="font-size:34px;letter-spacing:8px;font-weight:700;margin:20px 0;background:#f0f0f0;color:#141414;padding:12px 16px;border-radius:10px;display:inline-block">${code}</p><p style="color:#a0a0aa;font-size:14px;margin:0">It works for 10 minutes. If you did not ask for it, ignore this email.</p></div></div>`;
}

export async function emailStart(req: Request, env: EmailEnv, json: Json, apiError: Err): Promise<Response> {
  const b = (await req.json().catch(() => null)) as any;
  const email = typeof b?.email === "string" ? b.email.trim().toLowerCase() : "";
  if (!validEmail(email)) return apiError(400, "invalid_email", "Enter a valid email address.");
  if (!env.RESEND_API_KEY)
    return apiError(503, "email_unavailable", "Email codes are not available right now. Use Continue with Google.");
  const recent = await env.DB.prepare(
    "SELECT created_at FROM email_challenges WHERE email=? AND created_at>? ORDER BY created_at DESC LIMIT 6",
  )
    .bind(email, now() - 3600)
    .all<{ created_at: number }>();
  const rows = recent.results ?? [];
  if (rows.length >= 6) return apiError(429, "rate_limited", "Too many codes requested. Try again later.");
  if (rows[0] && now() - rows[0].created_at < RESEND_GAP)
    return apiError(429, "rate_limited", "Wait a moment before asking for another code.");
  const id = crypto.randomUUID();
  const code = emailCode();
  const expiresAt = now() + CODE_TTL;
  await env.DB.prepare("INSERT INTO email_challenges(id,email,code_hash,created_at,expires_at) VALUES(?,?,?,?,?)")
    .bind(id, email, await hashCode(env, id, code), now(), expiresAt)
    .run();
  const r = await fetch(`${env.RESEND_API_URL || "https://api.resend.com"}/emails`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: env.MAIL_FROM || "Dani Dex <login@mail.danlab.dev>",
      to: [email],
      subject: `${code} is your Dani Dex code`,
      html: mailHtml(code),
      text: `Your Dani Dex code is ${code}. It works for 10 minutes.`,
    }),
  });
  if (!r.ok) {
    await env.DB.prepare("DELETE FROM email_challenges WHERE id=?").bind(id).run();
    return apiError(502, "email_send_failed", "Could not send the code. Try again or use Continue with Google.");
  }
  return json({ challengeId: id, expiresAt: expiresAt * 1000, resendAt: (now() + RESEND_GAP) * 1000 });
}

export async function emailVerify(req: Request, env: EmailEnv, json: Json, apiError: Err): Promise<Response> {
  const b = (await req.json().catch(() => null)) as any;
  if (!b || typeof b.challengeId !== "string" || typeof b.code !== "string")
    return apiError(400, "invalid_request", "Invalid sign-in request.");
  const bad = () => apiError(400, "invalid_code", "That code is not right. Check it and try again.");
  const c = await env.DB.prepare("SELECT id,email,code_hash,attempts,expires_at,used FROM email_challenges WHERE id=?")
    .bind(b.challengeId)
    .first<any>();
  if (!c || c.used) return bad();
  if (now() > c.expires_at) return apiError(400, "sign_in_code_expired", "That code expired. Ask for a new one.");
  if (c.attempts >= MAX_ATTEMPTS) return apiError(429, "rate_limited", "Too many wrong tries. Ask for a new code.");
  await env.DB.prepare("UPDATE email_challenges SET attempts=attempts+1 WHERE id=?").bind(c.id).run();
  // The apps show the code as two groups of four (4UTD-EQQS) and send exactly what they show, while the
  // challenge stores the hash of the compact code. Normalise here or every sign-in from a formatted client fails.
  if ((await hashCode(env, c.id, b.code.replace(/[^A-Za-z0-9]/g, "").toUpperCase())) !== c.code_hash) return bad();
  const used = await env.DB.prepare("UPDATE email_challenges SET used=1 WHERE id=? AND used=0").bind(c.id).run();
  if (!used.meta.changes) return bad();
  let u = await env.DB.prepare(
    "SELECT id,email,name,given_name,family_name,avatar_url,locale,organization_domain FROM users WHERE lower(email)=? ORDER BY created_at LIMIT 1",
  )
    .bind(c.email)
    .first<any>();
  if (!u) {
    const id = crypto.randomUUID();
    const organizationDomain = inferOrganizationFromEmail(c.email);
    await env.DB.prepare(
      "INSERT INTO users(id,google_sub,email,name,organization_domain,created_at) VALUES(?,?,?,?,?,?)",
    )
      .bind(id, `email:${c.email}`, c.email, null, organizationDomain, now())
      .run();
    u = {
      id,
      email: c.email,
      name: null,
      given_name: null,
      family_name: null,
      avatar_url: null,
      locale: null,
      organization_domain: organizationDomain,
    };
    await recordReferral(env.DB, id, b.referralCode, Date.now()).catch(() => false);
  }
  const session = b64url(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)")
    .bind(await sha256(session), u.id, now(), now() + SESSION_TTL)
    .run();
  return json({
    sessionToken: session,
    user: {
      id: u.id,
      email: u.email,
      name: u.name ?? null,
      avatarUrl: u.avatar_url ?? null,
      givenName: u.given_name ?? null,
      familyName: u.family_name ?? null,
      locale: u.locale ?? null,
      organizationDomain: u.organization_domain ?? inferOrganizationFromEmail(u.email),
      analyticsEnabled: null,
    },
  });
}
