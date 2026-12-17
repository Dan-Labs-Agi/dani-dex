import type { Rectangle } from "electron";

/** The main window's top row, `--left-header-height` in src/renderer/src/styles/app-shell.css. */
export const MAIN_WINDOW_TOP_ROW_HEIGHT = 38;

/**
 * Where the island sits while the main window is focused. Pinned to the display top, level with the
 * menu bar: the island used to drop one top row below the main window's top edge, which put it low
 * on the screen whenever the window was not itself at the top.
 */
export function dynamicIslandFocusedBounds(island: Rectangle, _mainWindow: Rectangle): Rectangle {
  return island;
}

/**
 * Whether the island leaves only its sliver at the display top: true while Dani is running and some
 * other app holds focus, false when Dani has focus or there is no main window yet.
 */
export function islandTucksAway(mainWindow: { focused: boolean } | null): boolean {
  return mainWindow !== null && !mainWindow.focused;
}
