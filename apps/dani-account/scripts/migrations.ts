// Which migration files are still unapplied.
//
// D1 keeps applied migrations in its own `d1_migrations` table, one row per
// file name. Three migrations here share the 0007 prefix, so a check that
// reasons about a version number instead of a file name reports 0007 as done
// while two of its three files have never run. Everything below compares full
// file names for that reason.

const MIGRATION_FILE = /^\d{4}_[a-z0-9_]+\.sql$/;

/** Migration file names in the order wrangler applies them. */
export function migrationFiles(names: string[]): string[] {
  return names.filter((name) => MIGRATION_FILE.test(name)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** File names in `files` that no row in `applied` accounts for. */
export function pendingMigrations(files: string[], applied: string[]): string[] {
  const done = new Set(applied);
  return migrationFiles(files).filter((name) => !done.has(name));
}

/**
 * The names in a `wrangler d1 execute --json` response.
 *
 * Wrangler answers with one entry per statement, each holding a `results`
 * array. A statement that returns no rows still comes back as an entry with an
 * empty array, so an empty history is distinguishable from a reply this code
 * does not understand, which throws instead of reading as "nothing applied".
 */
export function appliedNamesFromExecuteJson(payload: unknown): string[] {
  if (!Array.isArray(payload)) {
    throw new Error("wrangler d1 execute did not return an array of statements.");
  }
  const names: string[] = [];
  for (const statement of payload) {
    if (typeof statement !== "object" || statement === null || !("results" in statement)) {
      throw new Error("wrangler d1 execute returned a statement without a results array.");
    }
    const { results } = statement;
    if (!Array.isArray(results)) {
      throw new Error("wrangler d1 execute returned a statement without a results array.");
    }
    for (const row of results) {
      if (typeof row !== "object" || row === null || !("name" in row) || typeof row.name !== "string") {
        throw new Error("wrangler d1 execute returned a row without a name column.");
      }
      names.push(row.name);
    }
  }
  return names;
}
