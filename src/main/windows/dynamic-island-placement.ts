import type { Rectangle } from "electron";

/** The main window's top row, `--left-header-height` in src/renderer/src/styles/app-shell.css. */
export const MAIN_WINDOW_TOP_ROW_HEIGHT = 38;

/**
 * Where the island sits while the main window is focused: centered on the main window, one top row
 * below its top edge. Never above the display top, so a window at the very top changes nothing.
 */
export function dynamicIslandFocusedBounds(island: Rectangle, mainWindow: Rectangle): Rectangle {
  const y = Math.round(mainWindow.y + MAIN_WINDOW_TOP_ROW_HEIGHT);
  if (y <= island.y) return island;
  return {
    ...island,
    x: Math.round(mainWindow.x + (mainWindow.width - island.width) / 2),
    y,
  };
}

/**
 * Whether the island leaves only its sliver at the display top: true while Dani is running and some
 * other app holds focus, false when Dani has focus or there is no main window yet.
 */
export function islandTucksAway(mainWindow: { focused: boolean } | null): boolean {
  return mainWindow !== null && !mainWindow.focused;
}
