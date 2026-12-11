/**
 * Google Takeout mailbox export -> messages.
 *
 * The reason this exists next to the API client: `gmail.readonly` is a restricted scope, so an app
 * that has not been through Google verification can only read mail for its own test users. A Takeout
 * export is the same mailbox with no scope, no token and no consent screen, so the feature works on
 * a real mailbox today and the pipeline is the same one the API feeds.
 *
 * Only what the digest needs is parsed: From, To, Subject, Date, and the text body. Attachments are
 * skipped, and MIME is read just deep enough to find the text part.
 */

import { type MailboxMessage, parseAddress } from "./mailbox-digest";

const MAX_HEADER_LINES = 400;

interface Part {
  headers: Map<string, string>;
  body: string;
}

function splitHeaders(block: string): { headers: Map<string, string>; rest: string } {
  const headers = new Map<string, string>();
  const lines = block.split(/\r?\n/u);
  let index = 0;
  let current = "";
  for (; index < lines.length && index < MAX_HEADER_LINES; index++) {
    const line = lines[index] ?? "";
    if (line === "") break;
    if (/^[ \t]/u.test(line) && current) {
      headers.set(current, `${headers.get(current) ?? ""} ${line.trim()}`);
      continue;
    }
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    current = line.slice(0, colon).trim().toLowerCase();
    headers.set(current, line.slice(colon + 1).trim());
  }
  return { headers, rest: lines.slice(index + 1).join("\n") };
}

function decodeQuotedPrintable(value: string): string {
  const withoutSoftBreaks = value.replace(/=\r?\n/gu, "");
  return withoutSoftBreaks.replace(/=([0-9A-F]{2})/giu, (_match, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );
}

function decodeBody(headers: Map<string, string>, body: string): string {
  const encoding = (headers.get("content-transfer-encoding") ?? "").toLowerCase();
  if (encoding === "quoted-printable") return decodeQuotedPrintable(body);
  if (encoding === "base64") {
    try {
      return Buffer.from(body.replace(/\s+/gu, ""), "base64").toString("utf8");
    } catch {
      return body;
    }
  }
  return body;
}

function headerText(headers: Map<string, string>, name: string): string {
  return headers.get(name) ?? "";
}

function parts(block: string, depth = 0): Part[] {
  const { headers, rest } = splitHeaders(block);
  const type = (headers.get("content-type") ?? "text/plain").toLowerCase();
  if (type.startsWith("multipart/") && depth < 4) {
    const boundary = /boundary="?([^";]+)"?/u.exec(headerText(headers, "content-type"))?.[1];
    if (boundary) {
      const segments = rest.split(`--${boundary}`);
      const nested = segments
        .slice(1, -1)
        .flatMap((segment) => parts(segment.replace(/^\r?\n/u, ""), depth + 1));
      if (nested.length) return nested;
    }
  }
  return [{ headers, body: decodeBody(headers, rest) }];
}

/** Splits an mbox file into message blocks. Takeout writes "From " separators, one per message. */
export function splitMbox(source: string): string[] {
  const blocks: string[] = [];
  let current: string[] = [];
  for (const line of source.split(/\r?\n/u)) {
    if (/^From [^\s@]+@[^\s]+ /u.test(line)) {
      if (current.length) blocks.push(current.join("\n"));
      current = [];
      continue;
    }
    current.push(line);
  }
  if (current.length) blocks.push(current.join("\n"));
  return blocks;
}

export function parseMboxMessage(block: string, index: number, owner: string): MailboxMessage | null {
  const { headers } = splitHeaders(block);
  const from = parseAddress(headerText(headers, "from"));
  if (!from.address) return null;
  const to = headerText(headers, "to")
    .split(",")
    .map((value) => parseAddress(value).address)
    .filter(Boolean);
  const textPart =
    parts(block).find((part) => (part.headers.get("content-type") ?? "").toLowerCase().startsWith("text/plain")) ??
    parts(block)[0];
  const dateValue = Date.parse(headerText(headers, "date"));
  const outgoing = owner !== "" && from.address === owner.toLowerCase();
  return {
    id: headerText(headers, "message-id").replace(/[<>]/gu, "") || `mbox-${index + 1}`,
    threadId: headerText(headers, "x-gm-thrid") || headerText(headers, "references") || `thread-${index + 1}`,
    from,
    to,
    subject: headerText(headers, "subject") || "(no subject)",
    date: Number.isNaN(dateValue) ? new Date(0).toISOString() : new Date(dateValue).toISOString(),
    body: textPart?.body ?? "",
    outgoing,
  };
}

export function readMbox(source: string, owner: string): MailboxMessage[] {
  return splitMbox(source)
    .map((block, index) => parseMboxMessage(block, index, owner))
    .filter((message): message is MailboxMessage => message !== null);
}
