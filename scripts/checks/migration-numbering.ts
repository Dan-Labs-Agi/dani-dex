/**
 * Migration files are applied in filename order, so the number in front of each name is the order people reason
 * about. Two files sharing a number make that order a matter of the words after it, which is how a deploy shipped
 * code whose migration production had never been given: the number said 0007 was done when only one 0007 was.
 *
 * The duplicates that already exist are recorded here rather than renamed, because renaming a file production may
 * already have applied would make it look unapplied and run it again. A new duplicate fails the check.
 */
export const KNOWN_DUPLICATE_NUMBERS: Readonly<Record<string, readonly (readonly string[])[]>> = {
  "apps/dani-account/migrations": [["0007_free_pool_usage.sql", "0007_slack.sql", "0007_user_google_profile.sql"]],
  "apps/auth-api/migrations": [
    ["0034_account_attribution.sql", "0034_server_claims.sql"],
    ["0071_cron_sweep_indexes.sql", "0071_membership_hidden_at.sql"],
  ],
};

const MIGRATION_FILE = /^(\d{4})_.+\.sql$/u;

export type MigrationDirectory = { directory: string; files: readonly string[] };

function sameFiles(left: readonly string[], right: readonly string[]): boolean {
  const a = [...left].sort();
  const b = [...right].sort();
  return a.length === b.length && a.every((file, at) => file === b[at]);
}

export function migrationNumberingProblems(directories: readonly MigrationDirectory[]): string[] {
  const problems: string[] = [];
  for (const { directory, files } of directories) {
    const byNumber = new Map<string, string[]>();
    for (const file of files) {
      const match = MIGRATION_FILE.exec(file);
      if (!match?.[1]) continue;
      byNumber.set(match[1], [...(byNumber.get(match[1]) ?? []), file]);
    }
    for (const [number, group] of [...byNumber].sort(([left], [right]) => left.localeCompare(right))) {
      if (group.length < 2) continue;
      if ((KNOWN_DUPLICATE_NUMBERS[directory] ?? []).some((known) => sameFiles(known, group))) continue;
      problems.push(
        `${directory}: ${group.length} migrations share the number ${number} (${[...group].sort().join(", ")}). Give the next one the number after the highest in the directory.`,
      );
    }
  }
  return problems;
}
