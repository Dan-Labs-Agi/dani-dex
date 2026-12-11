/**
 * A desktop teach recording: the screens the user passed through, in order, with the elements each
 * one showed. It holds no field values, so the agent asks for every value that the user typed, as
 * the browser teach recording does.
 */

export const DESKTOP_TEACH_MAX_SCREENS = 80;
export const DESKTOP_TEACH_MAX_ROWS = 60;

export interface DesktopTeachRow {
  role: string;
  name: string;
}

export interface DesktopTeachScreen {
  /** When the screen was read, as milliseconds since the epoch. */
  at: number;
  app: string;
  title: string;
  rows: DesktopTeachRow[];
}

export interface DesktopTeachStopInput {
  save: boolean;
}
