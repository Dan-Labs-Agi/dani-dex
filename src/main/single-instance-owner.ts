import { readlinkSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";

const SINGLETON_LOCK_FILE = "SingletonLock";

/**
 * A record on disk is a claim, not a fact. It names a process that may have ended, and a record whose process is gone
 * is stale: it is treated as no record at all, never as an owner to wait for. Anything the app reads before it starts
 * work — a lock, a pid file, a host record — is checked this way first: resolve the pid, prove the process is alive,
 * and where the record carries a start fingerprint compare it too, so a recycled pid cannot pass for the original.
 * The same rule applies to a record we did not write and cannot validate: ask the process that owns it rather than
 * believe the file.
 */
export type RecordOwner =
  | { readonly state: "absent" }
  | { readonly state: "stale"; readonly pid: number }
  | { readonly state: "live"; readonly pid: number };

/** Signal 0 asks the OS whether a pid exists without touching the process; EPERM means it exists and is not ours. */
export function processIsAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return typeof error === "object" && error !== null && "code" in error && error.code === "EPERM";
  }
}

/** The owner named by Electron's singleton lock, proved against a live process before it is believed. */
export function singleInstanceOwner(userDataPath: string): RecordOwner {
  let target: string;
  try {
    target = readlinkSync(join(userDataPath, SINGLETON_LOCK_FILE));
  } catch {
    return { state: "absent" };
  }
  const prefix = `${hostname()}-`;
  if (!target.startsWith(prefix)) return { state: "absent" };
  const pid = target.slice(prefix.length);
  if (!/^[1-9][0-9]*$/u.test(pid)) return { state: "absent" };
  return processIsAlive(Number(pid)) ? { state: "live", pid: Number(pid) } : { state: "stale", pid: Number(pid) };
}

/** The live owner's pid, or null when the lock is absent or stale. */
export function singleInstanceOwnerPid(userDataPath: string): number | null {
  const owner = singleInstanceOwner(userDataPath);
  return owner.state === "live" ? owner.pid : null;
}

export function singleInstanceExitMessage(owner: RecordOwner): string {
  if (owner.state === "live")
    return `Another dani-dex (process ${owner.pid}) uses this data folder. This start sends its request to that dani-dex and stops.`;
  if (owner.state === "stale")
    return `A dani-dex start stopped before it finished (process ${owner.pid} has ended) and left this data folder locked. This start clears that and continues.`;
  return "Another dani-dex uses this data folder. This start sends its request to that dani-dex and stops.";
}
