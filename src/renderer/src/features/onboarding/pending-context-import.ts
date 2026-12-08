import { saveEntriesOnce } from "../conversation/context-import-save";
import type { MemoriesPort } from "../conversation/memories-port";

/**
 * Context the user imported during first-run, before any agent exists. It is held on this
 * device (already secret-redacted by the import panel) until the first agent exists, then
 * saved to that agent's memories once and cleared.
 */
const KEY = "dani.pendingContextImport.v1";
const MAX_HELD = 40;

function decodeHeld(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function read(): string[] {
  try {
    return decodeHeld(JSON.parse(window.localStorage.getItem(KEY) ?? "null"));
  } catch {
    return [];
  }
}

function write(texts: string[]): void {
  try {
    if (texts.length === 0) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, JSON.stringify(texts));
  } catch {
    // Storage can be unavailable; the import then simply is not held.
  }
}

export function pendingContextCount(): number {
  return read().length;
}

export function addPendingContext(texts: string[]): void {
  const held = read();
  for (const text of texts) {
    if (held.length >= MAX_HELD) break;
    if (!held.includes(text)) held.push(text);
  }
  write(held);
}

/** Saves the held texts to the agent's memories, then clears what was saved. Returns how many remain held. */
export async function flushPendingContext(port: MemoriesPort): Promise<number> {
  const held = read();
  if (held.length === 0) return 0;
  const failed = await saveEntriesOnce(async () => (await port.list()).map((memory) => memory.text), port.create, held);
  write(failed);
  return failed.length;
}
