import type { Place } from "./screen-info";
import { containsWords, tokens } from "./words";

/** Something on screen that can be touched. Edges are in 0..1000 coordinates, like every action. */
export interface Element {
  label: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  place: Place;
  /** For a switch or checkbox: whether it is on. */
  on: boolean | null;
  /** Whether the app takes a press on it directly, without a finger on the screen. */
  clickable: boolean;
}

export function element(
  label: string,
  left: number,
  top: number,
  right: number,
  bottom: number,
  extra: Partial<Pick<Element, "place" | "on" | "clickable">> = {},
): Element {
  return { label, left, top, right, bottom, place: "button", on: null, clickable: true, ...extra };
}

export const centerX = (e: Element) => Math.trunc((e.left + e.right) / 2);
export const centerY = (e: Element) => Math.trunc((e.top + e.bottom) / 2);
const area = (e: Element) => (e.right - e.left) * (e.bottom - e.top);
export const contains = (e: Element, x: number, y: number) =>
  x >= e.left && x <= e.right && y >= e.top && y <= e.bottom;

export const sameElement = (a: Element, b: Element) =>
  a.label === b.label &&
  a.left === b.left &&
  a.top === b.top &&
  a.right === b.right &&
  a.bottom === b.bottom &&
  a.place === b.place &&
  a.on === b.on &&
  a.clickable === b.clickable;

const LISTED = 40;
const NAME = 48;
/** How far a button that only partly matches the name may be from where the model pointed. */
const NEAR = 150;

/** A model may copy a whole line of the list instead of only the name. */
const LISTED_LINE = /^"(.*)"(, (on|off))?( at \d+,\d+)?$|( \((on|off)\))$/;

function wantedName(button: string): string {
  const trimmed = button.trim();
  const line = LISTED_LINE.exec(trimmed);
  if (!line) return button;
  return line[0].startsWith('"') ? (line[1] ?? "") : trimmed.slice(0, -line[0].length);
}

const name = (text: string) => tokens(text).join(" ");
const shorten = (label: string) => label.replace(/\s+/g, " ").trim().slice(0, NAME).trim();

/** Long names are cut in the list, so the start of one counts as the whole. */
const matches = (e: Element, wanted: string) => name(e.label) === wanted || name(shorten(e.label)) === wanted;

export function named(all: readonly Element[], button: string): boolean {
  const wanted = name(wantedName(button));
  return wanted !== "" && all.some((e) => matches(e, wanted));
}

/** Every button with exactly this name. A row that holds a checkbox of the same name counts once. */
export function allNamed(all: readonly Element[], button: string): Element[] {
  const wanted = name(wantedName(button));
  if (!wanted) return [];
  const same = all.filter((e) => matches(e, wanted));
  return same.filter(
    (outer) =>
      !same.some(
        (inner) =>
          inner !== outer &&
          inner.clickable &&
          area(inner) < area(outer) &&
          contains(outer, centerX(inner), centerY(inner)),
      ),
  );
}

/**
 * Buttons that probably are `button`, for a screen the model has not seen and had to guess names on:
 * "Search" also finds "Search, tab 2 of 4", and with `loose` "Search songs".
 */
export function likely(all: readonly Element[], button: string, loose: boolean): Element[] {
  const exact = allNamed(all, button);
  if (exact.length) return exact;
  const wanted = wantedName(button);
  const before = (label: string) => label.split(",")[0] ?? label;
  const found = allNamed(
    all.filter((e) => e.label.includes(",")).map((e) => ({ ...e, label: before(e.label) })),
    wanted,
  );
  if (found.length) return all.filter((e) => found.some((f) => sameElement({ ...e, label: f.label }, f)));
  return loose ? all.filter((e) => containsWords(e.label, wanted)) : [];
}

/** The app called `wanted` among `apps`, as label and package. Null when none or several could be meant. */
export function appNamed(apps: ReadonlyArray<readonly [label: string, pkg: string]>, app: string): string | null {
  const words = tokens(app);
  const wanted = (words.length > 1 && words.at(-1) === "app" ? words.slice(0, -1) : words).join(" ");
  if (!wanted) return null;
  const only = (found: typeof apps) => {
    const packages = [...new Set(found.map(([, pkg]) => pkg))];
    return packages.length === 1 ? (packages[0] ?? null) : null;
  };
  const same = apps.filter(([label]) => name(label) === wanted);
  return only(same.length ? same : apps.filter(([label]) => containsWords(label, wanted)));
}

const distance = (e: Element, x: number, y: number) => (centerX(e) - x) ** 2 + (centerY(e) - y) ** 2;

export const nearest = (all: readonly Element[], x: number, y: number): Element | null =>
  all.reduce<Element | null>((best, e) => (!best || distance(e, x, y) < distance(best, x, y) ? e : best), null);

/** The button called `button`, nearest to (`x`, `y`) when there are several. */
export function findElement(all: readonly Element[], button: string, x: number, y: number): Element | null {
  const wanted = name(wantedName(button));
  if (!wanted) return null;
  return (
    nearest(
      all.filter((e) => matches(e, wanted)),
      x,
      y,
    ) ??
    nearest(
      all.filter((e) => containsWords(e.label, wanted) && (contains(e, x, y) || distance(e, x, y) <= NEAR * NEAR)),
      x,
      y,
    )
  );
}

/** A point on `target` that no smaller button covers: its center if possible. */
export function aim(all: readonly Element[], target: Element, x: number, y: number): [number, number] {
  const free = (px: number, py: number) =>
    !all.some((e) => e !== target && area(e) < area(target) && contains(e, px, py));
  const middle = (a: number, b: number) => Math.trunc((a + b) / 2);
  const cx = centerX(target);
  const cy = centerY(target);
  const columns = [cx, middle(target.left, cx), middle(cx, target.right)];
  const rows = [cy, middle(target.top, cy), middle(cy, target.bottom)];
  for (const py of rows) for (const px of columns) if (free(px, py)) return [px, py];
  return contains(target, x, y) ? [x, y] : [cx, cy];
}

/** What the model is told, from top to bottom: `"Bluetooth", on at 500,240`. */
export const describeElements = (all: readonly Element[]): string[] =>
  [...all]
    .sort((a, b) => centerY(a) - centerY(b) || centerX(a) - centerX(b))
    .slice(0, LISTED)
    .map((e) => {
      const state = e.on === null ? "" : e.on ? ", on" : ", off";
      return `"${shorten(e.label)}"${state} at ${centerX(e)},${centerY(e)}`;
    });
