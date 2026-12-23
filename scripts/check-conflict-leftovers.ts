import { spawnSync } from "node:child_process";
import { createDaniDexLogger } from "@dani-dex/logging";

/**
 * A merge that hit a conflict leaves .orig and .rej files behind, and nothing stopped them being committed:
 * they came back three times in one night. This check fails the build while one is tracked, so the cleanup is
 * a one-line delete at the moment it happens rather than a sweep days later.
 */
const LEFTOVER = /\.(orig|rej)$/u;

const logger = createDaniDexLogger("check-conflict-leftovers");

const result = spawnSync("git", ["ls-files", "-z"], { encoding: "utf8" });
if (result.status !== 0) {
  logger.error("git ls-files failed, so the tracked files could not be read.", { stderr: result.stderr });
  process.exit(1);
}

const leftovers = result.stdout.split("\u0000").filter((path) => LEFTOVER.test(path));

if (leftovers.length > 0) {
  logger.error("These files are merge conflict leftovers and must not be committed:", leftovers);
  logger.error("Delete them: git rm <path>. They are copies of files that already exist without the suffix.");
  process.exit(1);
}

logger.info("No merge conflict leftovers are tracked.");
