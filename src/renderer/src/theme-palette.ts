import type { AppThemePalette } from "@dani-dex/contracts/app-appearance";

function clear(color: string, percent: number): string {
  return `color-mix(in srgb, ${color} ${percent}%, transparent)`;
}

function mix(color: string, other: string, percent: number): string {
  return `color-mix(in srgb, ${color}, ${other} ${percent}%)`;
}

function paletteTokens({ scheme, colors }: AppThemePalette): Record<string, string> {
  const raised = scheme === "light" ? mix(colors.canvas, "#ffffff", 70) : colors.surface;
  const tabsBar = scheme === "light" ? mix(colors.canvas, colors.surface, 30) : colors.surface;
  return {
    "--dani-bg-canvas": colors.canvas,
    "--dani-bg-canvas-clear": clear(colors.canvas, 0),
    "--dani-bg-frame": colors.frame,
    "--dani-bg-sidebar": colors.sidebar,
    "--dani-bg-native-sidebar": colors.sidebar,
    "--dani-bg-sheet": raised,
    "--dani-bg-sheet-inset": colors.frame,
    "--dani-bg-grouped": raised,
    "--dani-bg-surface": raised,
    "--dani-bg-surface-raised": mix(raised, colors.text, 3),
    "--dani-bg-control": raised,
    "--dani-bg-control-hover": mix(raised, colors.text, 4),
    "--dani-bg-control-active": mix(raised, colors.text, 8),
    "--dani-tabs-bar-bg": tabsBar,
    "--dani-tabs-pill-bg": scheme === "light" ? raised : mix(colors.surface, colors.text, 8),
    "--openbot-marketplace-detail-bg": colors.frame,
    "--dani-bg-overlay": clear(colors.canvas, 92),
    "--dani-bg-glass": clear(raised, 76),
    "--dani-scroll-edge-overlay": clear(colors.canvas, 72),

    "--dani-border": clear(colors.border, 35),
    "--dani-border-strong": clear(colors.border, 50),
    "--dani-border-grouped": colors.border,
    "--dani-dialog-ring": clear(colors.border, 70),
    "--openbot-image-outline": clear(colors.border, 60),
    "--dani-hover": clear(colors.text, 5),

    "--dani-text-primary": colors.text,
    "--dani-text-secondary": mix(colors.text, colors.textMuted, 25),
    "--dani-text-muted": colors.textMuted,
    "--dani-text-dim": mix(colors.textMuted, colors.canvas, 30),
    "--dani-text-placeholder": colors.textMuted,
    "--dani-text-readable": colors.textMuted,
    "--dani-text-grouped-secondary": colors.textMuted,
    "--dani-settings-text-muted": colors.textMuted,

    "--dani-surface-light": colors.text,
    "--dani-text-on-light": colors.canvas,
    "--dani-text-muted-on-light": clear(colors.canvas, 64),
    "--dani-text-dim-on-light": clear(colors.canvas, 40),
    "--dani-border-on-light": clear(colors.canvas, 16),

    "--dani-accent": colors.accent,
    "--dani-accent-hover": mix(colors.accent, colors.text, 15),
    "--dani-accent-text": colors.accent,
    "--dani-accent-soft": clear(colors.accent, 16),
    "--dani-accent-strong": clear(colors.accent, 34),
    "--dani-text-on-accent": colors.accentForeground,

    "--dani-success": colors.success,
    "--dani-success-text": colors.success,
    "--dani-success-soft": clear(colors.success, 14),
    "--dani-success-wash": clear(colors.success, 6),
    "--dani-warning": colors.warning,
    "--dani-warning-text": colors.warning,
    "--dani-warning-soft": clear(colors.warning, 14),
    "--dani-danger": colors.danger,
    "--dani-danger-hover": mix(colors.danger, colors.text, 15),
    "--dani-danger-text": colors.danger,
    "--dani-danger-soft": clear(colors.danger, 14),
    "--dani-danger-soft-hover": clear(colors.danger, 22),
    "--dani-danger-focus": clear(colors.danger, 36),
    "--dani-danger-border": clear(colors.danger, 45),
  };
}

let applied: string[] = [];

export function applyThemePalette(palette: AppThemePalette | null): void {
  const style = document.documentElement.style;
  for (const name of applied) style.removeProperty(name);
  applied = [];
  if (palette === null) return;
  for (const [name, value] of Object.entries(paletteTokens(palette))) {
    style.setProperty(name, value);
    applied.push(name);
  }
}
