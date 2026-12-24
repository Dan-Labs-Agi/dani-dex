import { existsSync, linkSync } from "node:fs";
import { join } from "node:path";

export default ({ appOutDir, electronPlatformName, packager }) => {
  const broker = electronPlatformName === "win32" ? "dani-mcp.exe" : "dani-mcp";
  if (!existsSync(join(packager.getResourcesDir(appOutDir), "operator", broker))) {
    throw new Error(`The app has no Autopilot broker (operator/${broker}). Run "bun run build:operator-broker" first.`);
  }
  if (electronPlatformName === "linux") linkSync(join(appOutDir, "dani-dex"), join(appOutDir, "openbot"));
};
