/**
 * Mailbox -> digest. No model, no network, no app state: the same mailbox always produces the same
 * digest, so a profile can be re-derived and audited.
 *
 * The digest is what the extraction prompt reads, so it carries the only things a fact is allowed to
 * rest on: who wrote to whom, when, what the subject was, and the first part of what was said. Every
 * message in it is numbered ([m12]) and those numbers are the only evidence a fact may cite.
 */

import { MAILBOX_LIMITS, redactMailboxText } from "@openbot/contracts/gmail-profile";

export interface MailboxAddress {
  name: string;
  address: string;
}

export interface MailboxMessage {
  /** Provider message id. Stable, and the only thing a reviewer needs to open the mail. */
  id: string;
  threadId: string;
  from: MailboxAddress;
  to: readonly string[];
  subject: string;
  /** ISO 8601. */
  date: string;
  body: string;
  /** True when the mailbox owner sent it. */
  outgoing: boolean;
  /** Provider labels, when the source has them. Gmail's CATEGORY_* labels are the cheapest bulk signal. */
  labels?: readonly string[];
}

export interface DigestMessage {
  index: number;
  id: string;
  from: string;
  subject: string;
  date: string;
  outgoing: boolean;
}

export interface DigestContact {
  address: string;
  name: string;
  /** Messages in each direction. */
  incoming: number;
  outgoing: number;
  lastDate: string;
  lastSubject: string;
}

export interface MailboxDigest {
  text: string;
  messages: DigestMessage[];
  contacts: DigestContact[];
  /** Threads whose newest message is the owner's, so they are waiting on someone. */
  unanswered: { subject: string; to: string; days: number }[];
  stats: { read: number; kept: number; skipped: number; days: number };
}

export interface DigestOptions {
  /** Who the mailbox belongs to, printed in the digest header. */
  owner?: string;
  /** Messages older than this are only kept when the correspondent is a top contact. */
  recentDays?: number;
  now?: Date;
}

const BULK_LOCAL = /^(?:no-?reply|do-?not-?reply|notifications?|newsletter|news|updates?|billing|receipts?|alerts?|support|hello|team|mailer-daemon|postmaster)(?:[+._-]|$)/iu;
const BULK_DOMAIN =
  /(?:^|\.)(?:mailchimp|sendgrid|mailgun|constantcontact|hubspot|substack|beehiiv|shopifyemail|stripe\.com|github\.com|linkedin\.com|facebookmail|twitter|notion\.so|slack\.com|google\.com|apple\.com|amazon\.com|paypal\.com)$/iu;
const QUOTE_START =
  /^(?:on\s.{4,80}\bwrote:|from:\s|sent:\s|to:\s|subject:\s|>{1,}\s|--\s*$|sent from my |unsubscribe|view (?:this|it) in (?:your )?browser)/iu;
const SIGN_OFF = /^(?:best|regards|thanks|thank you|cheers|sincerely|warmly|yours)[,!.\s]*$/iu;

function addressOf(value: string): MailboxAddress {
  const trimmed = value.trim();
  const angled = /^(.*?)<([^>]+)>$/u.exec(trimmed);
  if (angled) return { name: (angled[1] ?? "").trim().replace(/^["']|["']$/gu, ""), address: (angled[2] ?? "").trim().toLowerCase() };
  return { name: "", address: trimmed.toLowerCase() };
}

export function parseAddress(value: string): MailboxAddress {
  return addressOf(value);
}

/**
 * Labels that mean "this is a broadcast, not a person": Gmail's promotions, updates and forums.
 * A supplier replying from a sales@ address is in primary, which is exactly why this is a label test
 * and not an address test.
 */
const BULK_LABELS = new Set(["CATEGORY_PROMOTIONS", "CATEGORY_UPDATES", "CATEGORY_FORUMS"]);

/** Broadcast markers in the raw body, for sources that carry no labels at all (a Takeout export). */
const BULK_BODY = /(?:unsubscribe|view (?:this|it) in (?:your )?browser|email preferences|manage (?:your )?subscription|no longer wish to receive)/iu;

/** Address that decides "is this bulk": the local part and the domain, never the display name. */
function bulkOf(address: string): boolean {
  const [local = "", domain = ""] = address.split("@");
  return BULK_LOCAL.test(local) || BULK_DOMAIN.test(domain);
}

/** Keeps what this message itself said: no HTML, no quoted replies, no signature block. */
export function cleanBody(body: string): string {
  const withoutHtml = body
    .replace(/<style[\s\S]*?<\/style>/giu, " ")
    .replace(/<script[\s\S]*?<\/script>/giu, " ")
    .replace(/<br\s*\/?>/giu, "\n")
    .replace(/<\/(?:p|div|li|tr|h\d)>/giu, "\n")
    .replace(/<[^>]+>/gu, " ");
  const lines: string[] = [];
  for (const raw of withoutHtml.split(/\r?\n/u)) {
    const line = raw.replace(/&nbsp;/gu, " ").replace(/&amp;/gu, "&").replace(/&lt;/gu, "<").replace(/&gt;/gu, ">").trim();
    if (QUOTE_START.test(line)) break;
    if (SIGN_OFF.test(line)) break;
    if (line) lines.push(line.replace(/\s+/gu, " "));
  }
  return redactMailboxText(lines.join(" ")).slice(0, MAILBOX_LIMITS.bodyCharacters).trim();
}

function day(iso: string): string {
  return iso.slice(0, 10);
}

function daysBetween(iso: string, now: Date): number {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return 0;
  return Math.max(0, Math.floor((now.getTime() - then) / 86_400_000));
}

/**
 * Builds the digest. Bulk mail is counted and then left out of the evidence set: receipts and
 * notifications are the one thing that would let a fact look supported when it is not.
 */
export function buildMailboxDigest(
  messages: readonly MailboxMessage[],
  options: DigestOptions = {},
): MailboxDigest {
  const now = options.now ?? new Date();
  const recentDays = options.recentDays ?? 60;
  const owner = options.owner?.trim() ?? "";
  const seen = new Set<string>();
  const usable: MailboxMessage[] = [];
  let skipped = 0;
  for (const message of messages) {
    if (seen.has(message.id)) continue;
    seen.add(message.id);
    const other = message.outgoing ? message.to[0] ?? "" : message.from.address;
    const labelled = (message.labels ?? []).some((label) => BULK_LABELS.has(label));
    if (bulkOf(other) || bulkOf(message.from.address) || labelled || (!message.outgoing && BULK_BODY.test(message.body))) {
      skipped++;
      continue;
    }
    usable.push(message);
  }

  const contacts = new Map<string, DigestContact>();
  for (const message of usable) {
    const other = message.outgoing ? addressOf(message.to[0] ?? "") : message.from;
    if (!other.address) continue;
    const existing = contacts.get(other.address);
    const entry: DigestContact = existing ?? {
      address: other.address,
      name: other.name,
      incoming: 0,
      outgoing: 0,
      lastDate: message.date,
      lastSubject: message.subject,
    };
    if (message.outgoing) entry.outgoing++;
    else entry.incoming++;
    if (Date.parse(message.date) > Date.parse(entry.lastDate)) {
      entry.lastDate = message.date;
      entry.lastSubject = message.subject;
      if (other.name) entry.name = other.name;
    }
    contacts.set(other.address, entry);
  }
  const ranked = [...contacts.values()].sort(
    (a, b) => b.incoming + b.outgoing - (a.incoming + a.outgoing) || Date.parse(b.lastDate) - Date.parse(a.lastDate),
  );
  const top = ranked.slice(0, MAILBOX_LIMITS.contacts);
  // Older mail is only worth reading when the person clearly corresponds with the sender, not when
  // they are simply the only other address in a small mailbox.
  const strong = new Set(
    ranked
      .filter((contact) => contact.incoming + contact.outgoing >= 3)
      .slice(0, 5)
      .map((contact) => contact.address),
  );

  // Newest first, then keep every message from a top correspondent even when it is older than the
  // recent window: the people someone actually corresponds with are the ones a profile needs.
  const ordered = [...usable].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  const selected: MailboxMessage[] = [];
  for (const message of ordered) {
    const other = message.outgoing ? addressOf(message.to[0] ?? "").address : message.from.address;
    const recent = daysBetween(message.date, now) <= recentDays;
    if (!recent && !strong.has(other)) continue;
    selected.push(message);
    if (selected.length >= MAILBOX_LIMITS.messages) break;
  }

  const lastByThread = new Map<string, MailboxMessage>();
  for (const message of ordered) {
    const current = lastByThread.get(message.threadId);
    if (!current || Date.parse(message.date) > Date.parse(current.date)) lastByThread.set(message.threadId, message);
  }
  const unanswered = [...lastByThread.values()]
    .filter((message) => message.outgoing && daysBetween(message.date, now) >= 3)
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .slice(0, 10)
    .map((message) => ({
      subject: message.subject,
      to: addressOf(message.to[0] ?? "").name || addressOf(message.to[0] ?? "").address,
      days: daysBetween(message.date, now),
    }));

  const lines: string[] = [];
  lines.push(`Mailbox of: ${owner || "(the person whose mailbox this is)"}`);
  lines.push(`Messages read: ${messages.length}. Usable after removing receipts, notifications and bulk mail: ${usable.length}.`);
  lines.push("");
  lines.push("People they correspond with most (name <address>: messages received / sent, newest subject):");
  for (const contact of top) {
    const who = contact.name ? `${contact.name} <${contact.address}>` : contact.address;
    lines.push(
      `- ${who}: ${contact.incoming} received / ${contact.outgoing} sent, last ${day(contact.lastDate)} "${contact.lastSubject}"`,
    );
  }
  if (unanswered.length) {
    lines.push("");
    lines.push("Sent by them, still unanswered:");
    for (const item of unanswered) lines.push(`- ${item.subject} (to ${item.to}, ${item.days} days ago)`);
  }
  lines.push("");
  lines.push("Messages, newest first:");
  const digestMessages: DigestMessage[] = [];
  let characters = lines.join("\n").length;
  for (const message of selected) {
    const index = digestMessages.length + 1;
    const from = message.outgoing
      ? `them -> ${addressOf(message.to[0] ?? "").name || addressOf(message.to[0] ?? "").address}`
      : `${message.from.name || message.from.address} <${message.from.address}>`;
    const body = cleanBody(message.body);
    const block = `[m${index}] ${day(message.date)} from ${from}\nSubject: ${message.subject}\n${body}`;
    if (characters + block.length > MAILBOX_LIMITS.digestCharacters) break;
    characters += block.length + 2;
    lines.push(block, "");
    digestMessages.push({
      index,
      id: message.id,
      from,
      subject: message.subject,
      date: message.date,
      outgoing: message.outgoing,
    });
  }

  return {
    text: lines.join("\n"),
    messages: digestMessages,
    contacts: top,
    unanswered,
    stats: { read: messages.length, kept: digestMessages.length, skipped, days: recentDays },
  };
}
