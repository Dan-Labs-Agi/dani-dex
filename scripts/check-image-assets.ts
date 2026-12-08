import { spawnSync } from "node:child_process";
import { createOpenBotLogger } from "@openbot/logging";

const ALLOWED_DIRECTORIES = [
  "build/",
  "gateway/docs/demo/",
  "docs/readme/",
  "docs/assets/readme/",
  "src/renderer/src/assets/",
  "src/renderer/stories/assets/",
  "packages/brand/src/",
  "packages/ui/src/assets/",
  "packages/ui/src/features/agents/characters/",
  "apps/mobile/assets/",
  "apps/browser-extension/public/icons/",
  "apps/auth-api/public/",
  "apps/auth-api/content-art/",
  "apps/auth-api/src/content/guides/media/",
  "scripts/hosting/desktop/",
  "docs/store-assets/",
  "harness/dani-core/assets/",
  "harness/dani-core/gateway/assets/",
  "harness/dani-core/optional-skills/",
  "harness/dani-core/plugins/",
  "harness/dani-core/tools/",
  "src/renderer/src/features/conversation/marks/",
] as const;

const IMAGE_FILE = /\.(avif|bmp|gif|heic|icns|ico|jpe?g|mov|mp4|png|svg|tiff?|webm|webp)$/i;

const logger = createOpenBotLogger("check-image-assets");

const result = spawnSync("git", ["ls-files", "-z"], { encoding: "utf8" });
if (result.status !== 0) {
  logger.error(`git ls-files failed: ${result.stderr}`);
  process.exit(1);
}

const misplaced = result.stdout
  .split("\0")
  .filter((path) => IMAGE_FILE.test(path))
  .filter((path) => !ALLOWED_DIRECTORIES.some((directory) => path.startsWith(directory)));

if (misplaced.length > 0) {
  logger.error(
    [
      "These image files are outside the allowed asset directories:",
      ...misplaced.map((path) => `  ${path}`),
      "Put pull request screenshots in the pull request body. If the product needs the file,",
      "move it to an allowed directory or add its directory in scripts/check-image-assets.ts.",
    ].join("\n"),
  );
  process.exit(1);
}
