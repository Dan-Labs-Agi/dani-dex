/** Local time text, in the formats the voice tools use. */
const two = (value: number) => String(value).padStart(2, "0");

export const clockTime = (date: Date) => `${two(date.getHours())}:${two(date.getMinutes())}`;

export const logTime = (date: Date) => `${clockTime(date)}:${two(date.getSeconds())}`;

export const isoMinute = (date: Date) =>
  `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${clockTime(date)}`;

const name = (date: Date, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(undefined, options).format(date);

/** "Tue 18:00". */
export const weekdayTime = (date: Date) => `${name(date, { weekday: "short" })} ${clockTime(date)}`;

/** "Tuesday 17 November 2026, 18:00". */
export const longDateTime = (date: Date) =>
  `${name(date, { weekday: "long" })} ${date.getDate()} ${name(date, { month: "long" })} ${date.getFullYear()}, ${clockTime(date)}`;

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const englishWeekday = (date: Date) => WEEKDAYS[date.getDay()] as string;

const TIME = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.\d{1,9})?)?$/;

/** A 24-hour "07:00", as `java.time.LocalTime` reads it. */
export function parseTime(text: string): { hour: number; minute: number; second: number } | null {
  const match = TIME.exec(text);
  return match ? { hour: Number(match[1]), minute: Number(match[2]), second: Number(match[3] ?? 0) } : null;
}

const DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T([^Z+-]+)(Z|[+-]\d{2}:\d{2})?$/;

/**
 * "2026-11-17T18:00" in local time, the same with an offset, or "18:00" for the next 6 pm.
 * Returns epoch milliseconds, or null when the text is none of these.
 */
export function parseWhen(text: string, now: number): number | null {
  const t = text.trim();
  const full = DATE_TIME.exec(t);
  if (full) {
    const [, year, month, day, rest, offset] = full;
    const time = parseTime(rest as string);
    const y = Number(year);
    const m = Number(month) - 1;
    const d = Number(day);
    const check = new Date(Date.UTC(y, m, d));
    if (!time || check.getUTCMonth() !== m || check.getUTCDate() !== d) return null;
    if (!offset) return new Date(y, m, d, time.hour, time.minute, time.second).getTime();
    const minutes =
      offset === "Z" ? 0 : (offset[0] === "-" ? -1 : 1) * (Number(offset.slice(1, 3)) * 60 + Number(offset.slice(4)));
    return Date.UTC(y, m, d, time.hour, time.minute, time.second) - minutes * 60_000;
  }
  const time = parseTime(t);
  if (!time) return null;
  const at = new Date(now);
  at.setHours(time.hour, time.minute, time.second, 0);
  if (at.getTime() <= now) at.setDate(at.getDate() + 1);
  return at.getTime();
}
