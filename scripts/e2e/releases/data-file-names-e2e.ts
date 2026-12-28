import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Effect } from "effect";
import { DatabaseCore } from "../../../src/backend/database/database-core";
import { dataFilePath } from "../../../src/backend/files/data-file-path";

const REPORT = resolve(import.meta.dirname, "../../../.dani-build/data-file-names-e2e.json");
const root = await mkdtemp(join(tmpdir(), "dani-dex-data-names-"));
const results: { name: string; passed: boolean }[] = [];
const check = (name: string, passed: boolean) => results.push({ name, passed });

async function open(folder: string, use: (core: DatabaseCore) => void): Promise<void> {
  const core = new DatabaseCore({ userDataPath: folder });
  await Effect.runPromise(core.initialize());
  use(core);
  core.close();
  Bun.gc(true);
}

const write = (core: DatabaseCore) =>
  core.connection.exec("CREATE TABLE name_check (value TEXT); INSERT INTO name_check VALUES ('kept')");
const read = (core: DatabaseCore) => core.connection.prepare("SELECT value FROM name_check").get()?.value;

try {
  const fresh = join(root, "fresh");
  await open(fresh, write);
  check("A new install makes dani-dex.db", existsSync(join(fresh, "dani-dex.db")));
  check(
    "A new install makes no file with the old name",
    !(await readdir(fresh)).some((file) => /openbot/iu.test(file)),
  );
  check(
    "A new install names its settings dani-dex",
    dataFilePath(fresh, "dani-dex-setup-v2.json").endsWith("dani-dex-setup-v2.json"),
  );

  const existing = join(root, "existing");
  await mkdir(existing);
  await rename(join(fresh, "dani-dex.db"), join(existing, "openbot.db"));
  await writeFile(join(existing, "openbot-setup-v2.json"), "{}");
  let kept: unknown;
  await open(existing, (core) => {
    kept = read(core);
  });
  check("An existing install keeps its rows", kept === "kept");
  check("An existing install keeps the file that an older release opens", existsSync(join(existing, "openbot.db")));
  check("An existing install gets no second database", !existsSync(join(existing, "dani-dex.db")));
  check(
    "An existing install keeps its settings file",
    dataFilePath(existing, "dani-dex-setup-v2.json") === join(existing, "openbot-setup-v2.json"),
  );

  const settingsOnly = join(root, "settings-only");
  await mkdir(settingsOnly);
  await writeFile(join(settingsOnly, "openbot-central-auth-v1.bin"), "");
  check(
    "A folder with only old settings keeps the old names",
    dataFilePath(settingsOnly, "dani-dex.db").endsWith("openbot.db"),
  );

  const both = join(root, "both");
  await mkdir(both);
  await writeFile(join(both, "dani-dex.db"), "");
  await writeFile(join(both, "openbot-setup-v2.json"), "{}");
  check(
    "The new database wins over a stray old file",
    dataFilePath(both, "dani-dex-setup-v2.json").endsWith("dani-dex-setup-v2.json"),
  );
} finally {
  Bun.gc(true);
  await rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
}

await mkdir(resolve(REPORT, ".."), { recursive: true });
await writeFile(REPORT, `${JSON.stringify(results, null, 2)}\n`);
for (const { name, passed } of results) process.stdout.write(`${passed ? "PASS" : "FAIL"} ${name}\n`);
if (results.some(({ passed }) => !passed)) process.exitCode = 1;
