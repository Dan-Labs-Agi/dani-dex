import { describe, expect, it } from "vitest";
import { appliedNamesFromExecuteJson, migrationFiles, pendingMigrations } from "./migrations";

// The real contents of apps/dani-account/migrations, in the order wrangler
// applies them. Three files share the 0007 prefix.
const FILES = [
  "0001_init.sql",
  "0002_remote.sql",
  "0003_email_codes.sql",
  "0004_telegram.sql",
  "0005_mobile_links.sql",
  "0006_catalog.sql",
  "0007_free_pool_usage.sql",
  "0007_slack.sql",
  "0007_user_google_profile.sql",
];

describe("pendingMigrations", () => {
  it("reports a file that was never applied even though its prefix was", () => {
    const applied = FILES.slice(0, 7);
    expect(pendingMigrations(FILES, applied)).toEqual(["0007_slack.sql", "0007_user_google_profile.sql"]);
  });

  it("does not read one 0007 file as covering the others", () => {
    const pending = pendingMigrations(FILES, ["0007_free_pool_usage.sql"]);
    expect(pending.filter((name) => name.startsWith("0007_"))).toEqual([
      "0007_slack.sql",
      "0007_user_google_profile.sql",
    ]);
  });

  it("returns nothing when every file is applied", () => {
    expect(pendingMigrations(FILES, FILES)).toEqual([]);
  });

  it("returns every file when nothing is applied", () => {
    expect(pendingMigrations(FILES, [])).toEqual(FILES);
  });

  it("keeps the order of the file names, whatever order the history is in", () => {
    expect(pendingMigrations([...FILES].reverse(), ["0001_init.sql"])).toEqual(FILES.slice(1));
  });

  it("ignores files that are not migrations", () => {
    expect(migrationFiles(["README.md", "0001_init.sql", ".DS_Store"])).toEqual(["0001_init.sql"]);
  });
});

describe("appliedNamesFromExecuteJson", () => {
  it("reads the names out of wrangler's statement results", () => {
    const payload = [
      {
        results: [{ name: "0001_init.sql" }, { name: "0002_remote.sql" }],
        success: true,
        meta: { duration: 1 },
      },
    ];
    expect(appliedNamesFromExecuteJson(payload)).toEqual(["0001_init.sql", "0002_remote.sql"]);
  });

  it("reads an empty history as empty", () => {
    expect(appliedNamesFromExecuteJson([{ results: [], success: true }])).toEqual([]);
  });

  it("refuses a reply it does not understand instead of calling it empty", () => {
    expect(() => appliedNamesFromExecuteJson({ error: "no such table" })).toThrow(/array of statements/);
    expect(() => appliedNamesFromExecuteJson([{ success: true }])).toThrow(/results array/);
    expect(() => appliedNamesFromExecuteJson([{ results: [{ id: 1 }] }])).toThrow(/name column/);
  });
});
