import { describe, expect, it } from "vitest";
import { migrationNumberingProblems } from "./migration-numbering";

const directory = "apps/example/migrations";

describe("migration numbering", () => {
  it("accepts one file per number", () => {
    expect(
      migrationNumberingProblems([{ directory, files: ["0001_init.sql", "0002_remote.sql", "0010_later.sql"] }]),
    ).toEqual([]);
  });

  it("reports two migrations sharing a number", () => {
    const problems = migrationNumberingProblems([
      { directory, files: ["0001_init.sql", "0002_remote.sql", "0002_slack.sql"] },
    ]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("share the number 0002");
  });

  it("allows the duplicates already recorded for an app", () => {
    expect(
      migrationNumberingProblems([
        {
          directory: "apps/dani-account/migrations",
          files: ["0006_catalog.sql", "0007_free_pool_usage.sql", "0007_slack.sql", "0007_user_google_profile.sql"],
        },
        {
          directory: "apps/auth-api/migrations",
          files: ["0034_account_attribution.sql", "0034_server_claims.sql", "0071_cron_sweep_indexes.sql"],
        },
      ]),
    ).toEqual([]);
  });

  it("still reports a fourth file joining them", () => {
    const problems = migrationNumberingProblems([
      {
        directory: "apps/dani-account/migrations",
        files: ["0007_free_pool_usage.sql", "0007_slack.sql", "0007_user_google_profile.sql", "0007_wallets.sql"],
      },
    ]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("0007_wallets.sql");
  });

  it("reports a new duplicate in an app that has none", () => {
    const problems = migrationNumberingProblems([
      { directory: "apps/auth-api/migrations", files: ["0086_a.sql", "0086_b.sql"] },
    ]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("0086");
  });
});
