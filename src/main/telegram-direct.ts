import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, open, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { isDynamicRecord, isString } from "@openbot/contracts/runtime-values";
import { TELEGRAM_FILE_BYTES_LIMIT } from "@openbot/contracts/signal-protocol/telegram-route";
import type { TelegramCallMethod, TelegramCallParams, TelegramCallResult } from "@openbot/contracts/signal-protocol/telegram-route";
import { Effect } from "effect";
import {
  type IngressDelivery,
  type IngressHandler,
  type IngressState,
  MessagingAdapterError,
  type MessagingIngress,
  type TelegramGateway,
  TelegramCallError,
} from "../backend/messaging/messaging-types";

const API = () => process.env.DANI_TELEGRAM_API_BASE?.trim() || "https://api.telegram.org";
const POLL_SECONDS = 25;
const CODE_TTL_MS = 15 * 60_000;

function fail(code: number, description: string, retryAfter: number | null = null): MessagingAdapterError {
  return new MessagingAdapterError({ cause: new TelegramCallError(code, description, retryAfter) });
}

interface Upload {
  chatId: number;
  fileName: string;
  threadId?: number;
  replyTo?: number;
}

/**
 * Runs a Telegram bot straight from the app with the user's own bot token (long polling),
 * so messages do not depend on a hosted relay.
 */
export class DirectTelegram {
  readonly #tokenFile: string;
  #token: string | null;
  #botId = "";
  #username = "";
  #codes = new Map<string, number>();
  #uploads = new Map<string, Upload>();
  #handler: IngressHandler | null = null;
  #listeners = new Set<() => void>();
  #running = false;
  #abort: AbortController | null = null;
  #offset = 0;

  constructor(tokenFile: string) {
    this.#tokenFile = tokenFile;
    this.#token = readTokenSync(tokenFile);
  }

  configured(): boolean {
    return this.#token !== null;
  }

  onChange(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  async setToken(token: string): Promise<void> {
    const clean = token.trim();
    await mkdir(dirname(this.#tokenFile), { recursive: true });
    await writeFile(this.#tokenFile, clean, { mode: 0o600 });
    this.#token = clean || null;
    this.#botId = "";
    this.#abort?.abort();
    if (this.#token && this.#handler) this.#start();
    for (const listener of this.#listeners) listener();
  }

  handle(handler: IngressHandler | null): void {
    this.#handler = handler;
    if (handler && this.#token) this.#start();
  }

  async #api(method: string, body: unknown, signal?: AbortSignal): Promise<unknown> {
    const token = this.#token;
    if (!token) throw fail(503, "telegram_not_configured");
    const response = await fetch(`${API()}/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: signal ?? AbortSignal.timeout(30_000),
    });
    const json: unknown = await response.json().catch(() => null);
    if (isDynamicRecord(json) && json.ok === true) return json.result;
    const params = isDynamicRecord(json) && isDynamicRecord(json.parameters) ? json.parameters : {};
    throw fail(
      response.status,
      isDynamicRecord(json) && isString(json.description) ? json.description : "telegram_error",
      typeof params.retry_after === "number" ? params.retry_after : null,
    );
  }

  async #identify(): Promise<void> {
    if (this.#botId) return;
    const me = await this.#api("getMe", {});
    if (isDynamicRecord(me)) {
      this.#botId = String(me.id ?? "");
      this.#username = isString(me.username) ? me.username : "";
    }
  }

  createLink(): Effect.Effect<{ botUsername: string; code: string }, MessagingAdapterError> {
    return Effect.tryPromise({
      try: async () => {
        await this.#identify();
        const code = randomBytes(24).toString("base64url");
        this.#codes.set(code, Date.now() + CODE_TTL_MS);
        return { botUsername: this.#username, code };
      },
      catch: (cause) => (cause instanceof MessagingAdapterError ? cause : new MessagingAdapterError({ cause })),
    });
  }

  #start(): void {
    if (this.#running) return;
    this.#running = true;
    void this.#loop();
  }

  async #loop(): Promise<void> {
    let delay = 1_000;
    while (this.#token && this.#handler) {
      const abort = new AbortController();
      this.#abort = abort;
      try {
        await this.#identify();
        const updates = await this.#api(
          "getUpdates",
          { offset: this.#offset, timeout: POLL_SECONDS, allowed_updates: ["message", "callback_query", "my_chat_member"] },
          AbortSignal.any([abort.signal, AbortSignal.timeout((POLL_SECONDS + 15) * 1_000)]),
        );
        delay = 1_000;
        if (Array.isArray(updates)) for (const update of updates) await this.#dispatch(update);
      } catch {
        if (!this.#token) break;
        await new Promise((resolve) => setTimeout(resolve, delay));
        delay = Math.min(delay * 2, 30_000);
      }
    }
    this.#running = false;
  }

  async #dispatch(update: unknown): Promise<void> {
    if (!isDynamicRecord(update)) return;
    if (typeof update.update_id === "number") this.#offset = update.update_id + 1;
    const handler = this.#handler;
    if (!handler) return;
    const chatId = chatOf(update);
    if (chatId === null) return;
    const message = isDynamicRecord(update.message) ? update.message : null;
    const text = message && isString(message.text) ? message.text.trim() : "";
    const code = /^\/start(?:@\w+)?\s+(\S+)/u.exec(text)?.[1];
    const expiry = code ? this.#codes.get(code) : undefined;
    const linked = code !== undefined && expiry !== undefined && expiry > Date.now();
    if (linked && code) this.#codes.delete(code);
    const delivery: IngressDelivery = {
      platform: "telegram",
      botId: this.#botId,
      body: Buffer.from(JSON.stringify(update)),
      linked,
    };
    await Effect.runPromise(handler(chatId, delivery).pipe(Effect.catch(() => Effect.void)));
  }

  readonly gateway: TelegramGateway = {
    available: () => this.#token !== null,
    call: <M extends TelegramCallMethod>(_botId: string, method: M, params: TelegramCallParams[M]) =>
      Effect.tryPromise({
        try: async (): Promise<TelegramCallResult> => {
          await this.#identify();
          if (method === "getMe") return { botId: this.#botId, username: this.#username };
          if (method === "getFile") {
            const p = params as TelegramCallParams["getFile"];
            const file = await this.#api("getFile", { file_id: p.file_id });
            if (!isDynamicRecord(file) || !isString(file.file_path)) throw fail(404, "file_unavailable");
            return { fileToken: file.file_path, fileSize: typeof file.file_size === "number" ? file.file_size : 0 };
          }
          if (method === "sendDocument") {
            const p = params as TelegramCallParams["sendDocument"];
            const uploadToken = randomBytes(18).toString("base64url");
            this.#uploads.set(uploadToken, {
              chatId: p.chat_id,
              fileName: p.file_name,
              ...(p.message_thread_id === undefined ? {} : { threadId: p.message_thread_id }),
              ...(p.reply_parameters ? { replyTo: p.reply_parameters.message_id } : {}),
            });
            return { uploadToken };
          }
          const result = await this.#api(method, params);
          return isDynamicRecord(result) && typeof result.message_id === "number" ? { messageId: result.message_id } : {};
        },
        catch: (cause) => (cause instanceof MessagingAdapterError ? cause : new MessagingAdapterError({ cause })),
      }),
    download: (fileToken, destination, maxBytes) =>
      Effect.tryPromise({
        try: async () => {
          const token = this.#token;
          if (!token) throw fail(503, "telegram_not_configured");
          const limit = Math.min(maxBytes, TELEGRAM_FILE_BYTES_LIMIT);
          const response = await fetch(`${API()}/file/bot${token}/${fileToken}`, { signal: AbortSignal.timeout(60_000) });
          if (!response.ok) throw fail(response.status, "file_unavailable");
          const bytes = new Uint8Array(await response.arrayBuffer());
          if (bytes.byteLength > limit) throw fail(413, "file_too_large");
          const file = await open(destination, "w", 0o600);
          try {
            await file.write(bytes);
          } finally {
            await file.close();
          }
        },
        catch: (cause) => (cause instanceof MessagingAdapterError ? cause : new MessagingAdapterError({ cause })),
      }),
    upload: (uploadToken, path) =>
      Effect.tryPromise({
        try: async () => {
          const token = this.#token;
          const upload = this.#uploads.get(uploadToken);
          if (!token || !upload) throw fail(404, "upload_unavailable");
          this.#uploads.delete(uploadToken);
          const form = new FormData();
          form.set("chat_id", String(upload.chatId));
          if (upload.threadId !== undefined) form.set("message_thread_id", String(upload.threadId));
          if (upload.replyTo !== undefined) form.set("reply_parameters", JSON.stringify({ message_id: upload.replyTo }));
          form.set("document", new Blob([await readFile(path)]), upload.fileName);
          const response = await fetch(`${API()}/bot${token}/sendDocument`, {
            method: "POST",
            body: form,
            signal: AbortSignal.timeout(60_000),
          });
          const json: unknown = await response.json().catch(() => null);
          if (isDynamicRecord(json) && json.ok === true && isDynamicRecord(json.result))
            return typeof json.result.message_id === "number" ? json.result.message_id : 0;
          throw fail(response.status, "upload_failed");
        },
        catch: (cause) => (cause instanceof MessagingAdapterError ? cause : new MessagingAdapterError({ cause })),
      }),
  };
}

function chatOf(update: Record<string, unknown>): string | null {
  const candidates = [
    update.message,
    update.my_chat_member,
    isDynamicRecord(update.callback_query) ? update.callback_query.message : null,
  ];
  for (const item of candidates)
    if (isDynamicRecord(item) && isDynamicRecord(item.chat) && item.chat.id !== undefined) return String(item.chat.id);
  return null;
}

function readTokenSync(file: string): string | null {
  try {
    const value = readFileSync(file, "utf8").trim();
    return value || null;
  } catch {
    return null;
  }
}

/** Uses the direct bot for Telegram when a token is configured, and the hosted relay otherwise. */
export function withDirectTelegram(base: MessagingIngress, direct: DirectTelegram): MessagingIngress {
  const gateway: TelegramGateway = {
    available: () => (direct.configured() ? true : base.telegram.available()),
    call: (botId, method, params) => (direct.configured() ? direct.gateway.call(botId, method, params) : base.telegram.call(botId, method, params)),
    download: (token, destination, max) =>
      direct.configured() ? direct.gateway.download(token, destination, max) : base.telegram.download(token, destination, max),
    upload: (token, path) => (direct.configured() ? direct.gateway.upload(token, path) : base.telegram.upload(token, path)),
  };
  const state = (): IngressState => (direct.configured() ? "online" : base.state());
  return {
    acquire: (platform) => base.acquire(platform),
    state,
    ...(base.failure ? { failure: () => (direct.configured() ? null : (base.failure?.() ?? null)) } : {}),
    onState: (listener) => {
      const offBase = base.onState(() => listener(state()));
      const offDirect = direct.onChange(() => listener(state()));
      return () => {
        offBase();
        offDirect();
      };
    },
    handle: (handler) => {
      base.handle(handler);
      direct.handle(handler);
    },
    telegram: gateway,
    reconnect: () => base.reconnect(),
    discord: (request, decode, file) => base.discord(request, decode, file),
    onDiscordRoutes: (listener) => base.onDiscordRoutes(listener),
    onLinkedRoutes: (platform, listener) => {
      if (platform !== "telegram") return base.onLinkedRoutes(platform, listener);
      const offBase = base.onLinkedRoutes(platform, (ids) => listener(direct.configured() ? null : ids));
      const offDirect = direct.onChange(() => listener(direct.configured() ? null : null));
      return () => {
        offBase();
        offDirect();
      };
    },
  };
}
