import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, linkSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const HOST_ARCHITECTURE = { x64: 1, arm64: 3 };
const REMOTE_DESKTOP_BINARIES = ["sunshine", "streamer", "web-server"];

const sha256 = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

export function replaceChecksums(manifest, root) {
  if (!existsSync(manifest)) return;
  const lines = readFileSync(manifest, "utf8")
    .trim()
    .split("\n")
    .map((line) => {
      const name = line.slice(66);
      return `${sha256(join(root, name))}  ${name}`;
    });
  writeFileSync(manifest, `${lines.join("\n")}\n`);
}

function stripRemoteDesktopRuntime(resources, architecture) {
  if (process.platform !== "linux" || HOST_ARCHITECTURE[process.arch] !== architecture) return;
  const distribution = join(resources, "remote-desktop-runtime");
  const root = join(distribution, "linux", process.arch);
  if (!existsSync(root)) return;
  execFileSync("strip", ["--strip-all", ...REMOTE_DESKTOP_BINARIES.map((name) => join(root, name))]);
  replaceChecksums(join(root, "SHA256SUMS.txt"), root);
  replaceChecksums(join(distribution, "DISTRIBUTION-SHA256SUMS.txt"), distribution);
}

export default ({ appOutDir, arch, electronPlatformName, packager }) => {
  const broker = electronPlatformName === "win32" ? "dani-mcp.exe" : "dani-mcp";
  if (!existsSync(join(packager.getResourcesDir(appOutDir), "operator", broker))) {
    throw new Error(`The app has no Autopilot broker (operator/${broker}). Run "bun run build:operator-broker" first.`);
  }
  if (electronPlatformName === "linux") {
    stripRemoteDesktopRuntime(packager.getResourcesDir(appOutDir), arch);
    linkSync(join(appOutDir, "dani-dex"), join(appOutDir, "openbot"));
  }
};
