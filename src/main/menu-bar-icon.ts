import type { Logger } from "@dani-dex/logging";
import { app, type NativeImage, nativeImage } from "electron";
import { resolveMenuBarIconPath } from "./app-icon";

export function loadMenuBarIcon(sourceRoot: string, logger: Pick<Logger, "warn">): NativeImage | null {
  if (process.platform !== "darwin") return null;
  const icon = nativeImage.createFromPath(
    resolveMenuBarIconPath({
      isPackaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
      sourceRoot,
    }),
  );
  if (!icon.isEmpty()) return icon;
  logger.warn("The menu bar icon is missing.");
  return null;
}
