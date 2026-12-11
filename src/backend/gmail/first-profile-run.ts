/**
 * Runs the Gmail read once for one person and leaves the app in the state the feature promises:
 * the facts are memories, the profile is the first thing the agent says, and a second run cannot
 * happen behind their back.
 *
 * Everything it touches is injected, so the whole decision - read, or skip because it was already
 * read, or skip because there is nothing durable in the mailbox - is testable without Electron, a
 * provider or a mailbox.
 */

import { profileMemories } from "@openbot/contracts/gmail-profile";
import type { GmailMailboxSource } from "./profile-service";
import { extractGmailProfile, hasProfileMarker, type GmailProfileServiceOptions, profileMemoryMarker } from "./profile-service";

export interface FirstProfileTarget {
  /** Everything the agent already knows, so a second read can be refused. */
  memories(): Promise<readonly string[]>;
  createMemory(text: string): Promise<void>;
  /** Appends the agent's opening message to its own thread. Never called when the thread has messages. */
  appendOpeningMessage(text: string): Promise<void>;
  /** True when the agent has already spoken in its thread, which means the opening line is too late. */
  hasSpoken(): Promise<boolean>;
}

export interface FirstProfileResult {
  status: "ready" | "already" | "empty" | "failed" | "late";
  lines: number;
  firstMessage: string;
  error?: string;
}

export async function runFirstProfile(
  source: GmailMailboxSource,
  target: FirstProfileTarget,
  options: GmailProfileServiceOptions,
): Promise<FirstProfileResult> {
  const memories = await target.memories();
  if (hasProfileMarker(memories)) return { status: "already", lines: 0, firstMessage: "" };
  const extraction = await extractGmailProfile(source, options);
  if (extraction.status !== "ready" || !extraction.profile) {
    return { status: extraction.status === "failed" ? "failed" : "empty", lines: 0, firstMessage: "", ...(extraction.error ? { error: extraction.error } : {}) };
  }
  const profile = extraction.profile;
  if (await target.hasSpoken()) {
    // The person has already started talking to the agent: the greeting is no longer the first
    // thing they see, so the facts still go in but the opening line is dropped rather than posted
    // in the middle of a conversation.
    await Promise.all(profileMemories(profile, `the mailbox read on ${today(options)}`).map((text) => target.createMemory(text)));
    await target.createMemory(profileMemoryMarker(extraction.owner, today(options)));
    return { status: "late", lines: profile.lines.length, firstMessage: "" };
  }
  for (const text of profileMemories(profile, `the mailbox read on ${today(options)}`)) await target.createMemory(text);
  await target.createMemory(profileMemoryMarker(extraction.owner, today(options)));
  await target.appendOpeningMessage(profile.firstMessage);
  return { status: "ready", lines: profile.lines.length, firstMessage: profile.firstMessage };
}

function today(options: GmailProfileServiceOptions): string {
  return (options.now?.() ?? new Date()).toISOString().slice(0, 10);
}
