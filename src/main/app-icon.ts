import { existsSync } from "node:fs";
import { join } from "node:path";
import { type AppLogoColor, type AppVariant, DEFAULT_APP_LOGO_COLOR } from "@dani-dex/contracts/ipc";

const APP_VARIANTS = ["production", "dev", "preview"] as const satisfies readonly AppVariant[];

export function readAppVariant(value: string | undefined, isPackaged: boolean): AppVariant {
  if (isAppVariant(value)) return value;
  return isPackaged ? "production" : "dev";
}

function appIconFileName(variant: AppVariant, platform: NodeJS.Platform): string {
  return platform === "darwin" ? `icon-${variant}-macos-safe-area.png` : `icon-${variant}.png`;
}

export function resolveAppIconPath(options: {
  variant: AppVariant;
  platform: NodeJS.Platform;
  isPackaged: boolean;
  resourcesPath: string;
  sourceRoot: string;
}): string {
  return options.isPackaged
    ? join(options.resourcesPath, "icons", appIconFileName(options.variant, options.platform))
    : join(options.sourceRoot, "build", appIconFileName(options.variant, options.platform));
}

export function resolveMenuBarIconPath(options: {
  isPackaged: boolean;
  resourcesPath: string;
  sourceRoot: string;
}): string {
  return options.isPackaged
    ? join(options.resourcesPath, "icons", "tray", "trayTemplate.png")
    : join(options.sourceRoot, "build", "macos", "tray", "trayTemplate.png");
}

export function resolveLogoColorIconPath(options: {
  color: AppLogoColor;
  platform: NodeJS.Platform;
  isPackaged: boolean;
  resourcesPath: string;
  sourceRoot: string;
}): string {
  const { color, ...location } = options;
  if (color === DEFAULT_APP_LOGO_COLOR) return resolveAppIconPath({ ...location, variant: "production" });
  const fileName = options.platform === "darwin" ? `icon-${color}-macos-safe-area.png` : `icon-${color}.png`;
  const path = options.isPackaged
    ? join(options.resourcesPath, "icons", "logo-colors", fileName)
    : join(options.sourceRoot, "build", "logo-colors", fileName);
  // A lean package ships no colour variants: the chosen colour falls back to the app icon instead of an
  // icon that is not there. Every other build has the file and takes the same path it always did.
  if (options.isPackaged && !existsSync(path)) return resolveAppIconPath({ ...location, variant: "production" });
  return path;
}

function isAppVariant(value: string | undefined): value is AppVariant {
  return APP_VARIANTS.some((variant) => variant === value);
}
