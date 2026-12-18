// Deploy the account Worker, and refuse to deploy code ahead of its schema.
//
// The Worker reads tables and columns that arrive in migrations. A deploy that
// runs ahead of one of them ships code that queries a column the database does
// not have, and the failure shows up in production rather than here. So this
// script reads the applied history out of D1, applies anything pending, reads
// it again, and only then deploys.
//
//   bun scripts/deploy.ts              apply pending migrations, then deploy
//   bun scripts/deploy.ts --check      stop if any migration is unapplied
//   bun scripts/deploy.ts --no-deploy  apply pending migrations, do not deploy

import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { appliedNamesFromExecuteJson, migrationFiles, pendingMigrations } from "./migrations";

const DATABASE = "dani-account";
const APP_DIR = fileURLToPath(new URL("..", import.meta.url));
const MIGRATIONS_DIR = join(APP_DIR, "migrations");
const WRANGLER = join(APP_DIR, "..", "..", "node_modules", ".bin", "wrangler");

const flags = new Set(process.argv.slice(2));
const checkOnly = flags.has("--check");
const shouldDeploy = !checkOnly && !flags.has("--no-deploy");

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

// Wrangler writes some failures to stderr and some to stdout, and an error
// with neither is only its exit status, which says nothing useful.
function reason(error: unknown): string {
  const parts: string[] = [];
  if (typeof error === "object" && error !== null) {
    if ("stderr" in error && typeof error.stderr === "string") {
      parts.push(error.stderr.trim());
    }
    if ("stdout" in error && typeof error.stdout === "string") {
      parts.push(error.stdout.trim());
    }
  }
  parts.push(error instanceof Error ? error.message : String(error));
  return parts.filter((part) => part.length > 0).join("\n");
}

function wrangler(argv: string[]): string {
  return execFileSync(WRANGLER, argv, { cwd: APP_DIR, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

// The applied history is D1's own `d1_migrations` table, one row per file name.
// A database that has never had a migration applied through wrangler has no
// such table, and that is reported rather than read as an empty history: this
// script does not guess what a schema it cannot see already contains.
function appliedMigrations(): string[] {
  let output: string;
  try {
    output = wrangler([
      "d1",
      "execute",
      DATABASE,
      "--remote",
      "--json",
      "--command",
      "SELECT name FROM d1_migrations ORDER BY id",
    ]);
  } catch (error) {
    stop(
      `Could not read the applied migrations of ${DATABASE}:\n${reason(error)}\n` +
        "Deploy stopped: the schema state of production is unknown.",
    );
  }
  let payload: unknown;
  try {
    payload = JSON.parse(output);
  } catch {
    stop(`Could not parse the reply from wrangler d1 execute:\n${output.trim()}`);
  }
  try {
    return appliedNamesFromExecuteJson(payload);
  } catch (error) {
    stop(`${reason(error)}\nDeploy stopped: the schema state of production is unknown.`);
  }
}

function list(names: string[]): string {
  return names.map((name) => `  ${name}`).join("\n");
}

const files = migrationFiles(readdirSync(MIGRATIONS_DIR));
let unapplied = pendingMigrations(files, appliedMigrations());

if (unapplied.length === 0) {
  console.log(`All ${files.length} migrations are applied to ${DATABASE}.`);
} else if (checkOnly) {
  stop(`${unapplied.length} of ${files.length} migrations are not applied to ${DATABASE}:\n${list(unapplied)}`);
} else {
  console.log(`Applying ${unapplied.length} of ${files.length} migrations to ${DATABASE}:\n${list(unapplied)}`);
  try {
    wrangler(["d1", "migrations", "apply", DATABASE, "--remote", "--yes"]);
  } catch (error) {
    stop(`Applying the migrations failed:\n${reason(error)}\nDeploy stopped.`);
  }
  unapplied = pendingMigrations(files, appliedMigrations());
  if (unapplied.length > 0) {
    stop(`Still unapplied after applying:\n${list(unapplied)}\nDeploy stopped.`);
  }
  console.log(`All ${files.length} migrations are applied to ${DATABASE}.`);
}

if (!shouldDeploy) {
  console.log("Not deploying.");
  process.exit(0);
}

execFileSync(WRANGLER, ["deploy"], { cwd: APP_DIR, stdio: "inherit" });
