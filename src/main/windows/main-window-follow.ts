/**
 * The events after which anything pinned to the main window has to be placed again.
 *
 * A window that is moved, resized, maximised or taken full screen changes where its top row is, and on
 * macOS the green button goes full screen without firing a resize, so "moved" and "resized" alone are
 * not enough to notice.
 */
export const MAIN_WINDOW_FOLLOW_EVENTS = [
  "moved",
  "resized",
  "maximize",
  "unmaximize",
  "enter-full-screen",
  "leave-full-screen",
] as const;

export interface FollowableMainWindow {
  on(event: string, listener: () => void): unknown;
}

/**
 * Attach `follow` to every event that moves, resizes, maximises or full-screens the main window.
 * Returns true when this call attached the listeners and false when that window was already followed,
 * so a caller may attach from as many places as it likes without registering twice.
 */
export function followMainWindow<W extends FollowableMainWindow>(
  main: W | null,
  followed: Set<W>,
  follow: () => void,
): boolean {
  if (main === null || followed.has(main)) return false;
  followed.add(main);
  for (const event of MAIN_WINDOW_FOLLOW_EVENTS) main.on(event, follow);
  return true;
}
