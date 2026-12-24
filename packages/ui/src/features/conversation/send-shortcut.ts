import type { AppTextKey } from "@dani-dex/i18n";

export type SendShortcutMode = "enter" | "mod-enter";

export type SendShortcut = "enter" | "meta-enter" | "ctrl-enter";

export type StopSendShortcut = "meta-enter" | "ctrl-enter" | "meta-shift-enter" | "ctrl-shift-enter";

export const SEND_SHORTCUT_MODES: readonly SendShortcutMode[] = ["enter", "mod-enter"];

export function parseSendShortcutMode(value: unknown): SendShortcutMode {
  return value === "mod-enter" ? "mod-enter" : "enter";
}

export function resolveSendShortcut(
  mode: SendShortcutMode,
  devicePlatform: "darwin" | "win32" | "linux",
): SendShortcut {
  if (mode !== "mod-enter") return "enter";
  return devicePlatform === "darwin" ? "meta-enter" : "ctrl-enter";
}

export function resolveStopSendShortcut(
  mode: SendShortcutMode,
  devicePlatform: "darwin" | "win32" | "linux",
): StopSendShortcut {
  const mac = devicePlatform === "darwin";
  if (mode === "mod-enter") return mac ? "meta-shift-enter" : "ctrl-shift-enter";
  return mac ? "meta-enter" : "ctrl-enter";
}

interface SendShortcutKey {
  readonly key: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
}

export function isSendShortcutKey(event: SendShortcutKey, shortcut: SendShortcut): boolean {
  if (event.key !== "Enter" || event.shiftKey || event.altKey) return false;
  if (shortcut === "enter") return !event.metaKey && !event.ctrlKey;
  if (shortcut === "meta-enter") return event.metaKey && !event.ctrlKey;
  return event.ctrlKey && !event.metaKey;
}

export function isStopSendShortcutKey(event: SendShortcutKey, shortcut: StopSendShortcut): boolean {
  if (event.key !== "Enter" || event.altKey) return false;
  const mac = shortcut === "meta-enter" || shortcut === "meta-shift-enter";
  const shift = shortcut === "meta-shift-enter" || shortcut === "ctrl-shift-enter";
  return event.metaKey === mac && event.ctrlKey === !mac && event.shiftKey === shift;
}

export const STOP_SEND_ARIA_KEY = {
  "meta-enter": "Meta+Enter",
  "ctrl-enter": "Control+Enter",
  "meta-shift-enter": "Meta+Shift+Enter",
  "ctrl-shift-enter": "Control+Shift+Enter",
} as const satisfies Record<StopSendShortcut, string>;

export const SHORTCUT_KEY_TEXT = {
  enter: "composer.key.enter",
  "meta-enter": "composer.key.metaEnter",
  "ctrl-enter": "composer.key.ctrlEnter",
  "meta-shift-enter": "composer.key.metaShiftEnter",
  "ctrl-shift-enter": "composer.key.ctrlShiftEnter",
} as const satisfies Record<SendShortcut | StopSendShortcut, AppTextKey>;

export function sendShortcutAriaKey(shortcut: SendShortcut): "Enter" | "Meta+Enter" | "Control+Enter" {
  if (shortcut === "meta-enter") return "Meta+Enter";
  if (shortcut === "ctrl-enter") return "Control+Enter";
  return "Enter";
}

const SEND_HINT_KEYS = {
  enter: "composer.send.hint.enter",
  "meta-enter": "composer.send.hint.modEnterMac",
  "ctrl-enter": "composer.send.hint.modEnterWin",
} as const satisfies Record<SendShortcut, AppTextKey>;

const SAVE_HINT_KEYS = {
  enter: "composer.save.hint.enter",
  "meta-enter": "composer.save.hint.modEnterMac",
  "ctrl-enter": "composer.save.hint.modEnterWin",
} as const satisfies Record<SendShortcut, AppTextKey>;

export function sendShortcutHintKey(shortcut: SendShortcut, action: "send" | "save"): AppTextKey {
  return action === "send" ? SEND_HINT_KEYS[shortcut] : SAVE_HINT_KEYS[shortcut];
}
