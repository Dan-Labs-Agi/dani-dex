/**
 * The handoff between a mailbox read and the next agent the person creates.
 *
 * The read runs outside the renderer (it needs a mailbox and a model, not a window), and the only
 * thing the renderer needs from it is the profile lines. They land in one small file under the app's
 * user data, and the first agent created afterwards opens with them. If the file is absent or
 * unreadable there is simply no profile, which is the normal state until a mailbox is connected.
 */

import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { GmailProfilePreview } from "@openbot/contracts/ipc";

export const GMAIL_PROFILE_FILE = "gmail-first-profile.json";

export interface PendingGmailProfile {
  owner: string;
  lines: string[];
  builtAt: string;
}

export async function writePendingGmailProfile(userDataDir: string, profile: PendingGmailProfile): Promise<void> {
  await writeFile(join(userDataDir, GMAIL_PROFILE_FILE), JSON.stringify(profile, null, 2), "utf8");
}

export async function readPendingGmailProfile(userDataDir: string): Promise<GmailProfilePreview> {
  let raw: string;
  try {
    raw = await readFile(join(userDataDir, GMAIL_PROFILE_FILE), "utf8");
  } catch {
    return { status: "unavailable", lines: [] };
  }
  try {
    const parsed = JSON.parse(raw) as { lines?: unknown };
    const lines = Array.isArray(parsed.lines) ? parsed.lines.filter((line): line is string => typeof line === "string") : [];
    return lines.length ? { status: "ready", lines } : { status: "empty", lines: [] };
  } catch {
    return { status: "failed", lines: [], error: "The saved Gmail profile could not be read." };
  }
}
