/**
 * The one-time extraction: a connected mailbox in, a short reviewable profile out.
 *
 * Two model calls, both without tools: facts first, then the profile from those facts. Everything
 * between them is validation, so a model that invents a person, a company or a wait cannot get it
 * into the profile: an unbacked fact is dropped before the profile prompt ever sees it, and a
 * profile line that names a fact that does not exist is dropped before the person ever sees it.
 */

import {
  buildGmailProfile,
  GMAIL_FACTS_PROMPT,
  GMAIL_PROFILE_PROMPT,
  type GmailProfile,
  MAILBOX_LIMITS,
  parseMailboxFacts,
  profileIsUsable,
  redactMailboxText,
} from "@openbot/contracts/gmail-profile";
import { buildMailboxDigest, type DigestContact, type MailboxMessage } from "./mailbox-digest";

/** A connected mailbox. The Gmail API client and the Takeout reader both satisfy this. */
export interface GmailMailboxSource {
  /** Signed-in address, so sent mail is recognised and the header names the person. */
  owner(): Promise<string>;
  messages(): Promise<MailboxMessage[]>;
}

export interface GmailProfileServiceOptions {
  /** One-shot model call with no tools, the same seam `askSideQuestion` uses. */
  generate: (prompt: string) => Promise<string>;
  /** The person's first name, used only to greet them. */
  personName?: string;
  now?: () => Date;
  onEvent?: (event: string, detail: Record<string, unknown>) => void;
}

export interface GmailProfileResult {
  status: "ready" | "empty" | "failed";
  /** Present whenever at least one line survived validation. */
  profile: GmailProfile | null;
  owner: string;
  messages: number;
  digestCharacters: number;
  contacts: DigestContact[];
  /** Lines and facts that were rejected, for the "what it got wrong" side of the review screen. */
  dropped: string[];
  error?: string;
  elapsedMs: number;
}

const MINIMUM_MESSAGES = 5;
const PROFILE_MARKER = "Gmail profile read";

/** The memory that records the read, so a mailbox is never dug through twice behind the person's back. */
export function profileMemoryMarker(owner: string, date: string): string {
  return `${PROFILE_MARKER} on ${date} from ${owner}`;
}

export function hasProfileMarker(memories: readonly string[]): boolean {
  return memories.some((memory) => memory.startsWith(PROFILE_MARKER));
}

function factsPrompt(digest: string): string {
  return `${GMAIL_FACTS_PROMPT}\n\n<mailbox_digest>\n${digest}\n</mailbox_digest>`;
}

function profilePrompt(facts: readonly { kind: string; text: string }[]): string {
  const numbered = facts.map((fact, index) => `f${index + 1} (${fact.kind}): ${fact.text}`).join("\n");
  return `${GMAIL_PROFILE_PROMPT}\n\n<facts>\n${numbered}\n</facts>`;
}

export async function extractGmailProfile(
  source: GmailMailboxSource,
  options: GmailProfileServiceOptions,
): Promise<GmailProfileResult> {
  const started = Date.now();
  const now = options.now?.() ?? new Date();
  const base = {
    owner: "",
    messages: 0,
    digestCharacters: 0,
    contacts: [] as DigestContact[],
    dropped: [] as string[],
    elapsedMs: 0,
  };
  try {
    const owner = await source.owner();
    const messages = await source.messages();
    const digest = buildMailboxDigest(messages, { owner, now });
    const common = { ...base, owner, messages: messages.length, digestCharacters: digest.text.length, contacts: digest.contacts };
    if (digest.messages.length < MINIMUM_MESSAGES) {
      options.onEvent?.("gmail_profile_skipped", { owner, messages: messages.length, kept: digest.messages.length });
      return { ...common, status: "empty", profile: null, elapsedMs: Date.now() - started };
    }

    const factsAnswer = await options.generate(factsPrompt(digest.text));
    const facts = parseMailboxFacts(redactMailboxText(factsAnswer), digest.messages.length);
    if (!facts.facts.length) {
      options.onEvent?.("gmail_profile_no_facts", { owner, kept: digest.messages.length });
      return { ...common, status: "empty", profile: null, dropped: facts.dropped, elapsedMs: Date.now() - started };
    }

    const profileAnswer = await options.generate(profilePrompt(facts.facts));
    const draft = buildGmailProfile(factsAnswer, profileAnswer, digest.messages, options.personName ?? "");
    const profile = draft?.profile ?? null;
    if (!profile || !profileIsUsable(profile)) {
      options.onEvent?.("gmail_profile_no_lines", { owner, facts: facts.facts.length });
      return {
        ...common,
        status: "empty",
        profile: profile && profile.facts.length ? profile : null,
        dropped: draft?.dropped ?? facts.dropped,
        elapsedMs: Date.now() - started,
      };
    }
    options.onEvent?.("gmail_profile_ready", {
      owner,
      messages: messages.length,
      facts: profile.facts.length,
      lines: profile.lines.length,
    });
    return {
      ...common,
      status: "ready",
      profile,
      dropped: draft?.dropped ?? [],
      elapsedMs: Date.now() - started,
    };
  } catch (caught) {
    const error = caught instanceof Error ? caught.message : String(caught);
    options.onEvent?.("gmail_profile_failed", { error });
    return { ...base, status: "failed", profile: null, error, elapsedMs: Date.now() - started };
  }
}

/** The lines the person kept after review, in the shape the profile needs. */
export function reviewedProfile(
  profile: GmailProfile,
  kept: readonly { text: string; facts: number[] }[],
): GmailProfile | null {
  const lines = kept
    .map((line) => ({ text: line.text.trim(), facts: line.facts }))
    .filter((line) => line.text.length > 0 && line.text.length <= MAILBOX_LIMITS.profileLineCharacters)
    .slice(0, MAILBOX_LIMITS.profileLines);
  if (!lines.length) return null;
  const next: GmailProfile = { ...profile, lines };
  return profileIsUsable(next) ? next : null;
}
