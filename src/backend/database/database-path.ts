import { copyFile, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";

/**
 * The app's SQLite store has had two names. Builds up to 0.81 wrote `openbot.db`; this one writes `dani-dex.db`.
 * A store is not a cache: conversations, agents and channel bindings live in it, so a build that opens the new name
 * on an upgraded profile starts empty and leaves the person's data orphaned on disk under the old one.
 *
 * So the rename is a migration, not a lookup. On first launch the legacy file is adopted: moved to the new name with
 * its write-ahead log and shared-memory files, or copied when the move is not possible, and the old file is left in
 * place rather than deleted. Nothing here merges two stores: when both names exist the new one is the store and the
 * legacy file is left untouched, because guessing which rows to keep is how a migration loses work.
 */
export const DATABASE_FILE = "dani-dex.db";
export const LEGACY_DATABASE_FILE = "openbot.db";

/** The files SQLite keeps beside a database. They have to travel with it or the adopted store opens torn. */
const SIDECARS = ["-wal", "-shm"] as const;

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * The file that holds the data right now. A profile that has not been adopted yet still holds it under the legacy
 * name, and the startup check has to read that one rather than an empty new file.
 */
export function databasePathFor(userDataPath: string): string {
  return join(userDataPath, DATABASE_FILE);
}

/** Where a build before the rename kept the store. It may or may not be there. */
export function legacyDatabasePathFor(userDataPath: string): string {
  return join(userDataPath, LEGACY_DATABASE_FILE);
}

export interface DatabaseAdoption {
  /** The store the app opens. */
  readonly path: string;
  /** True when this launch moved or copied a legacy store into place. */
  readonly adopted: boolean;
  /** True when the legacy file could not be moved and was copied instead, leaving the original in place. */
  readonly copied: boolean;
}

/**
 * Adopt a legacy store on first launch. Idempotent: once `dani-dex.db` exists nothing is moved, so every later
 * launch is a no-op and a downgrade that writes `openbot.db` again is never merged into the current store.
 */
export async function adoptLegacyDatabase(userDataPath: string): Promise<DatabaseAdoption> {
  const target = databasePathFor(userDataPath);
  const legacy = legacyDatabasePathFor(userDataPath);
  if (await exists(target)) return { path: target, adopted: false, copied: false };
  if (!(await exists(legacy))) return { path: target, adopted: false, copied: false };
  const move = async (from: string, to: string): Promise<boolean> => {
    try {
      await rename(from, to);
      return true;
    } catch {
      try {
        await copyFile(from, to);
        return false;
      } catch {
        throw new Error(`The legacy store at ${from} could not be adopted.`);
      }
    }
  };
  const copied = !(await move(legacy, target));
  for (const sidecar of SIDECARS) {
    const from = `${legacy}${sidecar}`;
    if (!(await exists(from))) continue;
    const to = `${target}${sidecar}`;
    if (await exists(to)) await rm(to, { force: true });
    await move(from, to);
  }
  return { path: target, adopted: true, copied };
}
