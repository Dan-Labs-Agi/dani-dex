import { readdirSync } from "node:fs";
import { join } from "node:path";

const PREFIX = "dani-dex";
const LEGACY_PREFIX = "openbot";
const DATABASE_FILE = `${PREFIX}.db`;
const LEGACY_FILE = new RegExp(`^${LEGACY_PREFIX}(?:\\.db|-[a-z-]+-v\\d+\\.(?:json|bin|txt))$`, "u");

const legacyFolders = new Map<string, boolean>();

function keepsLegacyNames(userDataPath: string): boolean {
  const known = legacyFolders.get(userDataPath);
  if (known !== undefined) return known;
  let files: string[];
  try {
    files = readdirSync(userDataPath);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return false;
    throw error;
  }
  const legacy = !files.includes(DATABASE_FILE) && files.some((file) => LEGACY_FILE.test(file));
  legacyFolders.set(userDataPath, legacy);
  return legacy;
}

export function dataFilePath(userDataPath: string, name: `${typeof PREFIX}${string}`): string {
  return join(userDataPath, keepsLegacyNames(userDataPath) ? `${LEGACY_PREFIX}${name.slice(PREFIX.length)}` : name);
}
