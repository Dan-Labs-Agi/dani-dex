import { createRequire } from "node:module";
import { release } from "node:os";
import {
  type AppAppearancePreference,
  DEFAULT_APP_APPEARANCE,
  DEFAULT_TRANSPARENT_WINDOW,
  selectedThemePalette,
} from "@openbot/contracts/app-appearance";
import { type BrowserWindow, nativeTheme } from "electron";

interface NativeGlass {
  isGlassSupported(): boolean;
  addView(handle: Buffer, options: { cornerRadius?: number; tintColor?: string; opaque?: boolean }): number;
}

let nativeGlass: NativeGlass | null | undefined;

function isNativeGlass(value: unknown): value is NativeGlass {
  return typeof value === "object" && value !== null && "isGlassSupported" in value && "addView" in value;
}

function isDefaultNativeGlass(value: unknown): value is { default: NativeGlass } {
  return typeof value === "object" && value !== null && "default" in value && isNativeGlass(value.default);
}

// Real macOS 26 Liquid Glass (NSGlassEffectView) through a native addon. Null on other systems.
function loadNativeGlass(): NativeGlass | null {
  if (nativeGlass !== undefined) return nativeGlass;
  nativeGlass = null;
  if (process.platform !== "darwin" || Number.parseInt(release().split(".")[0] ?? "0", 10) < 25) return null;
  try {
    const mod = createRequire(import.meta.url)("electron-liquid-glass");
    const candidate = isNativeGlass(mod) ? mod : isDefaultNativeGlass(mod) ? mod.default : null;
    if (candidate !== null && candidate.isGlassSupported()) nativeGlass = candidate;
  } catch {
    nativeGlass = null;
  }
  return nativeGlass;
}

const GLASS_CORNER_RADIUS = 14;

const LIGHT_WINDOW_BACKGROUND = "#f5f5f6";

const GLASS_VIBRANCY = "under-window";

let current: AppAppearancePreference = {
  appearance: DEFAULT_APP_APPEARANCE,
  transparentWindow: DEFAULT_TRANSPARENT_WINDOW,
  palette: null,
  palettes: [],
  chatBackgroundLight: null,
  chatBackgroundDark: null,
  interfaceFont: null,
  codeFont: null,
};
const listeners = new Set<() => void>();

export function setWindowAppearance(preference: AppAppearancePreference): void {
  current = { ...preference };
  const appearance = selectedThemePalette(preference)?.scheme ?? preference.appearance;
  nativeTheme.themeSource = preference.transparentWindow ? appearance : "system";
  for (const listener of listeners) listener();
}

export function windowBackgroundColor(darkColor: string): string {
  const palette = selectedThemePalette(current);
  if (palette !== null) return palette.colors.canvas.slice(0, 7);
  const dark = current.appearance === "system" ? nativeTheme.shouldUseDarkColors : current.appearance === "dark";
  return dark ? darkColor : LIGHT_WINDOW_BACKGROUND;
}

export function followAppearance(window: BrowserWindow, darkColor: string): void {
  const update = () => {
    if (!window.isDestroyed()) window.setBackgroundColor(windowBackgroundColor(darkColor));
  };
  follow(window, update);
}

export function setInitialWindowGlass(transparentWindow: boolean): void {
  current = { ...current, transparentWindow };
}

export function glassWindowOptions(
  darkColor: string,
): { vibrancy: typeof GLASS_VIBRANCY } | { transparent: true; backgroundColor: string } | { backgroundColor: string } {
  if (current.transparentWindow && loadNativeGlass() !== null)
    return { transparent: true, backgroundColor: "#00000000" };
  return current.transparentWindow
    ? { vibrancy: GLASS_VIBRANCY }
    : { backgroundColor: windowBackgroundColor(darkColor) };
}

export function followWindowGlass(window: BrowserWindow, darkColor: string): void {
  let glass = current.transparentWindow;
  const native = loadNativeGlass();
  let nativeApplied = false;
  const applyNative = () => {
    if (native === null || nativeApplied || window.isDestroyed() || !current.transparentWindow) return;
    nativeApplied = true;
    native.addView(window.getNativeWindowHandle(), { cornerRadius: GLASS_CORNER_RADIUS });
  };
  if (native !== null && current.transparentWindow) window.webContents.once("did-finish-load", applyNative);
  const update = () => {
    if (window.isDestroyed()) return;
    if (current.transparentWindow !== glass) {
      glass = current.transparentWindow;
      if (native === null) window.setVibrancy(glass ? GLASS_VIBRANCY : null);
    }
    window.setBackgroundColor(glass ? "#00000000" : windowBackgroundColor(darkColor));
  };
  update();
  follow(window, update);
}

function follow(window: BrowserWindow, update: () => void): void {
  nativeTheme.on("updated", update);
  listeners.add(update);
  window.once("closed", () => {
    nativeTheme.off("updated", update);
    listeners.delete(update);
  });
}
