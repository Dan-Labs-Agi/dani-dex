import { isDynamicRecord, isString } from "@dani-dex/contracts/runtime-values";
import { fetch } from "expo/fetch";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { dismissBrowser, openBrowserAsync } from "expo-web-browser";
import { AppState, Linking } from "react-native";
import TcpSocket from "react-native-tcp-socket";
import { isIOS } from "@/shared/lib/platform";
import { currentText } from "@/shared/lib/text";
import { native } from "../model/native-module";
import { boundedText } from "./bounded-text";
import { callbackCode, callbackResponse } from "./callback";
import { type ChatCredentials, exchangedCredentials, storedCredentials } from "./credentials";
import { SIGN_IN_RETURN } from "./return-link";

/** Public-client PKCE. Only the system browser sees the login page. */
const CLIENT = "app_EMoamEEZ73f0CkXaXp7hrann";
const ISSUER = "https://auth.openai.com";
const CALLBACK = "http://127.0.0.1:1455/auth/callback";
const SESSION = "dani.dash.chatgpt-session";
const OPTIONS = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
/** Finish before Android's three-minute shortService limit. */
const CALLBACK_MS = 170_000;
const REQUEST_LINE_MS = 3000;
const MAX_REQUEST_LINE = 16_384;
const EXCHANGE_MS = 25_000;
const MAX_TOKEN_BODY = 131_072;

class Denied extends Error {}

class ExchangeFailed extends Error {
  constructor(readonly status: number) {
    super("Token exchange refused");
  }
}

/** The encrypted session. The first read moves what the Kotlin version saved. */
function storedSession(): string | null {
  const stored = SecureStore.getItem(SESSION, OPTIONS);
  // Empty while a sign-out is still deleting it.
  if (stored !== null) return stored || null;
  const old = native?.legacyChatSession() ?? null;
  if (old === null) return null;
  SecureStore.setItem(SESSION, old, OPTIONS);
  native?.forgetLegacyChatSession();
  return old;
}

export function chatSignedIn(): boolean {
  try {
    return storedSession() !== null;
  } catch {
    return false;
  }
}

export function chatSignOut(): void {
  native?.forgetLegacyChatSession();
  // The synchronous write comes first, so the session is unusable as soon as this returns.
  SecureStore.setItem(SESSION, "", OPTIONS);
  void SecureStore.deleteItemAsync(SESSION, OPTIONS);
}

function readSession(): Record<string, unknown> {
  const raw = storedSession();
  const session: unknown = raw ? JSON.parse(raw) : null;
  if (!isDynamicRecord(session)) throw new Error("Sign-in required");
  return session;
}

async function exchange(
  fields: Record<string, string>,
  refreshing: ChatCredentials | null = null,
): Promise<ChatCredentials> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), EXCHANGE_MS);
  try {
    const response = await fetch(`${ISSUER}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: Object.entries({ ...fields, client_id: CLIENT })
        .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
        .join("&"),
      redirect: "manual",
      credentials: "omit",
      signal: abort.signal,
    });
    if (response.status !== 200) throw new ExchangeFailed(response.status);
    const result: unknown = JSON.parse(await boundedText(response, MAX_TOKEN_BODY));
    if (!isDynamicRecord(result)) throw new Error("Invalid token response");
    const credentials = exchangedCredentials(result, refreshing);
    const expiresIn = typeof result.expires_in === "number" ? result.expires_in : 3600;
    SecureStore.setItem(
      SESSION,
      JSON.stringify({
        access_token: credentials.token,
        account_id: credentials.accountId ?? undefined,
        refresh_token:
          isString(result.refresh_token) && result.refresh_token ? result.refresh_token : fields.refresh_token,
        expires: Date.now() + expiresIn * 1000,
      }),
      OPTIONS,
    );
    return credentials;
  } finally {
    clearTimeout(timer);
  }
}

/** The bearer for a request, refreshed when asked or about to expire. */
export async function chatCredentials(refresh: boolean): Promise<ChatCredentials> {
  const session = readSession();
  const credentials = storedCredentials(session);
  if (!refresh && typeof session.expires === "number" && session.expires > Date.now() + 60_000) return credentials;
  if (!isString(session.refresh_token)) throw new Error("Sign-in required");
  return exchange({ grant_type: "refresh_token", refresh_token: session.refresh_token }, credentials);
}

const base64Url = (base64: string) => base64.replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

const random = () => base64Url(btoa(String.fromCharCode(...Crypto.getRandomBytes(32))));

/** Listens on the loopback address for the redirect, opening the browser once it can be received. */
function receiveCode(url: string, state: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let done = false;
    const server = TcpSocket.createServer((socket) => {
      let line = "";
      socket.setTimeout(REQUEST_LINE_MS, () => socket.destroy());
      socket.on("error", () => socket.destroy());
      socket.on("data", (data) => {
        if (done) return;
        line += data.toString();
        const end = line.indexOf("\n");
        if (end < 0 && line.length < MAX_REQUEST_LINE) return;
        const answer = callbackCode(line.slice(0, end < 0 ? MAX_REQUEST_LINE : end).trimEnd(), state);
        if (!answer) return void socket.destroy();
        done = true;
        clearTimeout(timer);
        const { t } = currentText();
        const body = t(answer.code ? "mobile.settings.dash.signIn.return" : "mobile.settings.dash.signIn.declined");
        const finish = () => {
          socket.destroy();
          server.close();
          if (answer.code) resolve(answer.code);
          else reject(new Denied());
        };
        // A browser that has gone away must not lose the code.
        const giveUp = setTimeout(finish, REQUEST_LINE_MS);
        socket.write(callbackResponse(body, isIOS ? null : SIGN_IN_RETURN), "utf8", () => {
          clearTimeout(giveUp);
          finish();
        });
      });
    });
    const fail = (error: unknown) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      server.close();
      reject(error);
    };
    const timer = setTimeout(() => fail(new Error("Sign-in expired")), CALLBACK_MS);
    server.on("error", fail);
    server.listen({ port: 1455, host: "127.0.0.1", reuseAddress: true }, () => {
      // iOS stops an app behind the browser, and then nothing receives the redirect. This browser opens
      // inside the app and has the cookies of Safari's own pages. Closing it ends the sign-in.
      if (isIOS) openBrowserAsync(url).then(() => fail(new Denied()), fail);
      else Linking.openURL(url).catch(fail);
    });
  });
}

/** Android can block the network for as long as the browser is in front. */
function appInFront(): Promise<void> {
  return new Promise((resolve) => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next !== "active") return;
      subscription.remove();
      resolve();
    });
    if (AppState.currentState !== "active") return;
    subscription.remove();
    resolve();
  });
}

async function login(): Promise<void> {
  const state = random();
  const verifier = random();
  const challenge = base64Url(
    await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
      encoding: Crypto.CryptoEncoding.BASE64,
    }),
  );
  const query = Object.entries({
    response_type: "code",
    client_id: CLIENT,
    redirect_uri: CALLBACK,
    scope: "openid profile email offline_access",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    id_token_add_organizations: "true",
    codex_cli_simplified_flow: "true",
    originator: "dandroid",
  })
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join("&");
  // The listener is closed by now, and the one-time code is only held in memory.
  const code = await receiveCode(`${ISSUER}/oauth/authorize?${query}`, state).finally(() => {
    if (isIOS) void dismissBrowser().catch(() => undefined);
  });
  await appInFront();
  await exchange({ grant_type: "authorization_code", code, redirect_uri: CALLBACK, code_verifier: verifier });
}

let signingIn = false;

/** Signs in to ChatGPT in the browser. Null on success, else why not. */
export async function chatSignIn(): Promise<string | null> {
  const { t } = currentText();
  if (!native) return t("mobile.settings.dash.signIn.failed");
  if (signingIn) return t("mobile.settings.dash.signIn.open");
  signingIn = true;
  try {
    await native.startSignIn();
    await login();
    return null;
  } catch (error) {
    if (error instanceof Denied) return t("mobile.settings.dash.signIn.incomplete");
    if (error instanceof ExchangeFailed)
      return t("mobile.settings.dash.signIn.refused", { status: String(error.status) });
    return t("mobile.settings.dash.signIn.failed");
  } finally {
    signingIn = false;
    await native.stopSignIn().catch(() => undefined);
  }
}
