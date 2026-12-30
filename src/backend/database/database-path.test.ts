import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { adoptLegacyDatabase, DATABASE_FILE, databasePathFor, LEGACY_DATABASE_FILE } from "./database-path";

const roots: string[] = [];

async function profile(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "dani-dex-store-"));
  roots.push(root);
  return root;
}

/** A store in the shape a build before the rename left behind: real tables and a row a person would miss. */
function writeLegacyStore(path: string): void {
  const db = new DatabaseSync(path);
  try {
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY)");
    db.exec("INSERT INTO schema_migrations (version) VALUES (8)");
    db.exec("CREATE TABLE conversations (id TEXT PRIMARY KEY, title TEXT NOT NULL)");
    db.exec("INSERT INTO conversations (id, title) VALUES ('c1', 'the thread I was in the middle of')");
  } finally {
    db.close();
  }
}

function titlesIn(path: string): string[] {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    return db
      .prepare("SELECT title FROM conversations ORDER BY id")
      .all()
      .map((row) => String(row.title));
  } finally {
    db.close();
  }
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("adoptLegacyDatabase", () => {
  it("adopts a legacy store instead of starting on an empty one", async () => {
    const root = await profile();
    writeLegacyStore(join(root, LEGACY_DATABASE_FILE));
    const adoption = await adoptLegacyDatabase(root);
    expect(adoption.adopted).toBe(true);
    expect(adoption.path).toBe(join(root, DATABASE_FILE));
    expect(titlesIn(adoption.path)).toEqual(["the thread I was in the middle of"]);
    // The store was moved, not copied, so the old name is gone and cannot be opened as a second, stale store.
    expect(await readdir(root)).not.toContain(LEGACY_DATABASE_FILE);
  });

  it("does nothing on the second launch", async () => {
    const root = await profile();
    writeLegacyStore(join(root, LEGACY_DATABASE_FILE));
    await adoptLegacyDatabase(root);
    const again = await adoptLegacyDatabase(root);
    expect(again.adopted).toBe(false);
    expect(titlesIn(again.path)).toEqual(["the thread I was in the middle of"]);
  });

  it("leaves a profile with no store alone and does not create one", async () => {
    const root = await profile();
    const adoption = await adoptLegacyDatabase(root);
    expect(adoption.adopted).toBe(false);
    expect(adoption.path).toBe(databasePathFor(root));
    expect(await readdir(root)).toEqual([]);
  });

  it("never merges a legacy store into an existing current one", async () => {
    const root = await profile();
    writeLegacyStore(join(root, LEGACY_DATABASE_FILE));
    const current = new DatabaseSync(join(root, DATABASE_FILE));
    try {
      current.exec("CREATE TABLE conversations (id TEXT PRIMARY KEY, title TEXT NOT NULL)");
      current.exec("INSERT INTO conversations (id, title) VALUES ('c9', 'the store this build has been using')");
    } finally {
      current.close();
    }
    const adoption = await adoptLegacyDatabase(root);
    expect(adoption.adopted).toBe(false);
    expect(titlesIn(adoption.path)).toEqual(["the store this build has been using"]);
    expect(await readdir(root)).toContain(LEGACY_DATABASE_FILE);
  });

  it("carries the write-ahead log across with the store", async () => {
    const root = await profile();
    const legacy = join(root, LEGACY_DATABASE_FILE);
    writeLegacyStore(legacy);
    // A closed WAL store keeps its log beside it until the next checkpoint; adoption must not leave it behind.
    await writeFile(`${legacy}-wal`, "");
    const adoption = await adoptLegacyDatabase(root);
    expect(adoption.adopted).toBe(true);
    expect(await readdir(root)).toContain(`${DATABASE_FILE}-wal`);
    expect(await readdir(root)).not.toContain(`${LEGACY_DATABASE_FILE}-wal`);
  });
});
