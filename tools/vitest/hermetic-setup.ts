import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll } from "vitest";
import { isolateTestEnvironment } from "./hermetic-environment";

// Vitest must run on node. Under bun's runtime zod 4 resolves to a module where the named `z` export is
// undefined, so every test that builds a schema while its module loads dies on "z.string is not a function",
// and the failure looks like a broken source file rather than a broken runner. Fail here instead, where the
// message names the cause.
if ("Bun" in globalThis) {
  throw new Error(
    "Run vitest with node, not bun. Under bun's runtime zod's named z export is undefined and every schema built at import time fails. Use `node ./node_modules/vitest/vitest.mjs run ...` or `bun run test:backend`.",
  );
}

const home = mkdtempSync(join(tmpdir(), "dani-dex-test-home-"));
isolateTestEnvironment(process.env, home);

afterAll(() => {
  rmSync(home, { recursive: true, force: true });
});
