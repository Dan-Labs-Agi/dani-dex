import { linkSync } from "node:fs";
import { join } from "node:path";

export default ({ appOutDir, electronPlatformName }) => {
  if (electronPlatformName === "linux") linkSync(join(appOutDir, "dani-dex"), join(appOutDir, "openbot"));
};
