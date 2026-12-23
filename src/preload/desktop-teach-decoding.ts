import { DESKTOP_TEACH_MAX_ROWS, type DesktopTeachScreen } from "@dani-dex/contracts/ipc";
import { decodeList, decodeRecord, requiredNumber, requiredString } from "@dani-dex/contracts/ipc-decoding";
import { isString } from "@dani-dex/contracts/runtime-values";

export function decodeDesktopTeachScreens(value: unknown): DesktopTeachScreen[] {
  return decodeList(value, "desktop teach screens", (entry) => {
    const screen = decodeRecord(entry, "desktop teach screen");
    const rows = decodeList(screen.rows, "desktop teach rows", (row) => {
      const element = decodeRecord(row, "desktop teach row");
      return { role: isString(element.role) ? element.role : "", name: requiredString(element, "name") };
    });
    if (rows.length > DESKTOP_TEACH_MAX_ROWS) throw new Error("Too many elements in a desktop teach screen.");
    return {
      at: requiredNumber(screen, "at"),
      app: requiredString(screen, "app"),
      title: requiredString(screen, "title"),
      rows,
    };
  });
}
