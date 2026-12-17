import { readdirSync } from "node:fs";
import { join } from "node:path";
import { type MigrationDirectory, migrationNumberingProblems } from "./migration-numbering";

const APPS = "apps";

function migrationDirectories(root = "."): MigrationDirectory[] {
  const directories: MigrationDirectory[] = [];
  for (const app of readdirSync(join(root, APPS), { withFileTypes: true })) {
    if (!app.isDirectory()) continue;
    const directory = join(APPS, app.name, "migrations");
    let files: string[];
    try {
      files = readdirSync(join(root, directory));
    } catch {
      continue;
    }
    if (files.some((file) => file.endsWith(".sql"))) directories.push({ directory, files });
  }
  return directories;
}

const problems = migrationNumberingProblems(migrationDirectories());
if (problems.length > 0) {
  process.stderr.write(`Migration numbers are ambiguous:\n${problems.map((problem) => `  ${problem}`).join("\n")}\n`);
  process.exit(1);
}
process.stdout.write("Migration numbers are unique in every app.\n");
