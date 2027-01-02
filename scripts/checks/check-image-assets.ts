import { spawnSync } from "node:child_process";
import { createDaniDexLogger } from "@dani-dex/logging";

const ALLOWED_DIRECTORIES = [
  "build/",
  "resources/hermes-prebuilt/web_dist/",
  "gateway/docs/demo/",
  "docs/readme/",
  "docs/assets/readme/",
  "src/renderer/public/flags/",
  "src/renderer/src/assets/",
  "src/renderer/stories/assets/",
  "packages/brand/src/",
  "packages/ui/src/assets/",
  "packages/ui/src/features/agents/characters/",
  "apps/mobile/assets/",
  "mobile/apps/mobile/assets/",
  "mobile/apps/mobile/modules/dash/android/src/main/res/",
  "mobile/docs/",
  "mobile/packages/brand/src/",
  "apps/browser-extension/public/icons/",
  "apps/landing/",
  "apps/auth-api/public/",
  "apps/auth-api/content-art/",
  "apps/auth-api/src/content/guides/media/",
  "scripts/hosting/desktop/",
  "docs/store-assets/",
] as const;

/**
 * Single files that belong where they are, with the reason. A directory of images belongs in the list above;
 * this is for one file inside a tree that is otherwise not ours to arrange.
 */
const ALLOWED_FILES = [
  // The prebuilt runtime ships its own favicon: a build artefact of that bundle, not a stray asset.
  "resources/hermes-prebuilt/web_dist/favicon.ico",
] as const;

const IMAGE_FILE = /\.(avif|bmp|gif|heic|icns|ico|jpe?g|mov|mp4|png|svg|tiff?|webm|webp)$/i;

const logger = createDaniDexLogger("check-image-assets");

const result = spawnSync("git", ["ls-files", "-z"], { encoding: "utf8" });
if (result.status !== 0) {
  logger.error(`git ls-files failed: ${result.stderr}`);
  process.exit(1);
}

const misplaced = result.stdout
  .split("\0")
  .filter((path) => IMAGE_FILE.test(path))
  .filter((path) => !ALLOWED_DIRECTORIES.some((directory) => path.startsWith(directory)))
  .filter((path) => !ALLOWED_FILES.some((allowed) => path === allowed));

if (misplaced.length > 0) {
  logger.error(
    [
      "These image files are outside the allowed asset directories:",
      ...misplaced.map((path) => `  ${path}`),
      "Put pull request screenshots in the pull request body. If the product needs the file,",
      "move it to an allowed directory or add its directory in scripts/checks/check-image-assets.ts.",
    ].join("\n"),
  );
  process.exit(1);
}
