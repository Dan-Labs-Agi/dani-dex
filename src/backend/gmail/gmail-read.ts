/**
 * Read-only Gmail client. Nothing here writes, and nothing here holds a token: the caller passes one
 * in, so this stays testable without a network and the app decides where the token comes from.
 *
 * The app's sign-in asks Google for `openid email profile` only. Reading a mailbox needs the extra
 * `gmail.readonly` scope (`GMAIL_READ_SCOPE`), which Google treats as restricted: it works for the
 * app's test users while the OAuth client is in testing, and needs Google verification before any
 * outside user can grant it.
 */

import { MAILBOX_LIMITS, redactMailboxText } from "@openbot/contracts/gmail-profile";
import { type MailboxMessage, parseAddress } from "./mailbox-digest";

const API = "https://gmail.googleapis.com/gmail/v1/users/me";
const PAGE = 100;
const MAX_PAGES = 8;
const TIMEOUT_MS = 20_000;
const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);
const FIELDS = [
  "id",
  "threadId",
  "labelIds",
  "snippet",
  "internalDate",
  "payload/mimeType",
  "payload/headers",
  "payload/body/data",
  "payload/parts/mimeType",
  "payload/parts/body/data",
  "payload/parts/parts/mimeType",
  "payload/parts/parts/body/data",
].join(",");

export class GmailReadError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "GmailReadError";
    this.status = status;
  }
}

export interface GmailReadOptions {
  accessToken: string;
  /** Messages to read. One-time work, so this is a ceiling. */
  limit?: number;
  /** Only mail newer than this Gmail query, e.g. "newer_than:2y". */
  query?: string;
  fetch?: typeof fetch;
  signal?: AbortSignal;
}

interface MessagePart {
  mimeType?: string;
  body?: { data?: string };
  parts?: MessagePart[];
}

interface MessageResource {
  id?: string;
  threadId?: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: {
    mimeType?: string;
    headers?: { name?: string; value?: string }[];
    body?: { data?: string };
    parts?: MessagePart[];
  };
}

function header(resource: MessageResource, name: string): string {
  const found = resource.payload?.headers?.find((item) => item.name?.toLowerCase() === name.toLowerCase());
  return found?.value?.trim() ?? "";
}

function decode(data: string | undefined): string {
  if (!data) return "";
  try {
    return Buffer.from(data.replace(/-/gu, "+").replace(/_/gu, "/"), "base64").toString("utf8");
  } catch {
    return "";
  }
}

/** Walks the MIME tree for the first text part; the plain part wins over the HTML one. */
function textOf(part: MessagePart | undefined, depth = 0): string {
  if (!part || depth > 6) return "";
  if (part.mimeType === "text/plain" && part.body?.data) return decode(part.body.data);
  for (const child of part.parts ?? []) {
    const text = textOf(child, depth + 1);
    if (text) return text;
  }
  if (part.mimeType === "text/html" && part.body?.data) return decode(part.body.data);
  return "";
}

function toMessage(resource: MessageResource, owner: string): MailboxMessage | null {
  if (!resource.id || !resource.threadId) return null;
  const from = parseAddress(header(resource, "from"));
  const to = header(resource, "to")
    .split(",")
    .map((value) => parseAddress(value).address)
    .filter(Boolean);
  const labels = resource.labelIds ?? [];
  const outgoing = labels.includes("SENT") || (owner !== "" && from.address === owner.toLowerCase());
  const date = resource.internalDate
    ? new Date(Number.parseInt(resource.internalDate, 10)).toISOString()
    : new Date(header(resource, "date")).toISOString();
  const body = redactMailboxText(textOf(resource.payload) || resource.snippet || "");
  return {
    id: resource.id,
    threadId: resource.threadId,
    from,
    to,
    subject: header(resource, "subject") || "(no subject)",
    date,
    body,
    outgoing,
  };
}

async function call<T>(url: string, options: GmailReadOptions, attempt = 0): Promise<T> {
  const doFetch = options.fetch ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const abort = () => controller.abort();
  options.signal?.addEventListener("abort", abort, { once: true });
  try {
    const response = await doFetch(url, {
      headers: { Authorization: `Bearer ${options.accessToken}`, Accept: "application/json" },
      signal: controller.signal,
    });
    if (RETRY_STATUS.has(response.status) && attempt < 2) {
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
      return await call<T>(url, options, attempt + 1);
    }
    if (!response.ok) {
      throw new GmailReadError(
        response.status === 401 || response.status === 403
          ? "Gmail refused the token. The person has to grant read access again."
          : `Gmail answered ${response.status}.`,
        response.status,
      );
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", abort);
  }
}

/** The signed-in address, which decides which messages count as sent. */
export async function readProfile(options: GmailReadOptions): Promise<{ emailAddress: string }> {
  return await call<{ emailAddress: string }>(`${API}/profile`, options);
}

/**
 * Reads up to `limit` messages. Returns them oldest-last, in the order Gmail lists them, with the
 * mailbox owner's address applied so outgoing mail is recognised even without a SENT label.
 */
export async function readMailbox(options: GmailReadOptions): Promise<MailboxMessage[]> {
  const limit = Math.min(options.limit ?? MAILBOX_LIMITS.messages, MAILBOX_LIMITS.messages);
  const owner = (await readProfile(options)).emailAddress ?? "";
  const messages: MailboxMessage[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < MAX_PAGES && messages.length < limit; page++) {
    const params = new URLSearchParams({ maxResults: String(Math.min(PAGE, limit - messages.length)) });
    if (options.query) params.set("q", options.query);
    if (pageToken) params.set("pageToken", pageToken);
    const listing = await call<{ messages?: { id?: string }[]; nextPageToken?: string }>(
      `${API}/messages?${params.toString()}`,
      options,
    );
    for (const item of listing.messages ?? []) {
      if (!item.id || messages.length >= limit) continue;
      const resource = await call<MessageResource>(
        `${API}/messages/${encodeURIComponent(item.id)}?format=full&fields=${encodeURIComponent(FIELDS)}`,
        options,
      );
      const message = toMessage(resource, owner);
      if (message) messages.push(message);
    }
    pageToken = listing.nextPageToken;
    if (!pageToken) break;
  }
  return messages;
}
