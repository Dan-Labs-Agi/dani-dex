import type { Action } from "./actions";
import { sensitivity } from "./cloud-gate";
import { aim, allNamed, centerX, centerY, type Element, likely, nearest, sameElement } from "./elements";
import { mentionsPlaceholder } from "./placeholders";
import { PAYMENT_PACKAGES } from "./safety-lists";
import { checkAction } from "./safety-policy";
import { joinedText, type ScreenInfo } from "./screen-info";
import { containsWords } from "./words";

export const MAX_CURSORS = 5;
export const MAX_STAGES = 6;

type Point = [number, number];

/** One named cursor pressing one button. */
export interface Press {
  cursor: string;
  button: string;
  /** Roughly where it is, to tell buttons with the same name apart. */
  at: Point | null;
  /** For a switch or checkbox: what it should end up as. One that already is gets left alone. */
  on: boolean | null;
}

/**
 * What happens on one screen, in this order: open an app, press buttons together, type into the
 * focused field, search. The next stage waits until `expect`, if any, is on the screen.
 */
export interface Stage {
  presses: Press[];
  expect: string;
  open: string;
  type: string;
  enter: boolean;
}

export const stageOf = (parts: Partial<Stage>): Stage => ({
  presses: [],
  expect: "",
  open: "",
  type: "",
  enter: false,
  ...parts,
});

export interface Plan {
  stages: Stage[];
  note: string;
}

export interface PlanResult {
  /** Null when every stage finished. */
  problem: string | null;
  /** What happened, in order, either way. */
  done: string[];
}

/** One reading of the phone. */
export interface PlanScreen {
  info: ScreenInfo;
  elements: Element[];
  /** Changes whenever another window, keyboard or field comes up. */
  window: number;
  /** A text field that is safe to type in has the cursor. */
  field: boolean;
}

/** What a plan needs from the phone. An interface so the rules can be tested without one. */
export interface PlanPhone {
  /** A fresh reading, or null when the session ended or Dash may not act here. */
  read(): Promise<PlanScreen | null>;
  /** Moves every cursor to its button at once: name and point. */
  point(cursors: Array<[string, Point]>): Promise<void>;
  /** Presses `element`, which must come from the last `read`. */
  press(cursor: string, element: Element): Promise<boolean>;
  /** The package of the app with this name, or null when that isn't clear. */
  app(name: string): Promise<string | null>;
  open(pkg: string): Promise<boolean>;
  type(text: string): Promise<boolean>;
  /** Presses Enter, but only where the field says that means search. */
  search(): Promise<boolean>;
  /** The owner spoke or ended the session. */
  readonly stopped: boolean;
}

export interface PlanTimes {
  /** How long a stage may take to appear, and an app to open and load. */
  waitMs: number;
  openMs: number;
  /** How long a press may take to show. */
  changeMs: number;
  /** Exact names get this long to appear before a similar one will do. */
  exactMs: number;
  pollMs: number;
}

const TIMES: PlanTimes = { waitMs: 4000, openMs: 9000, changeMs: 1500, exactMs: 700, pollMs: 60 };
const INTERRUPTED = "The owner interrupted. Listen before you act.";

class Stop extends Error {}

interface Target {
  press: Press;
  element: Element;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const sameList = <T>(a: readonly T[], b: readonly T[], same: (x: T, y: T) => boolean) =>
  a.length === b.length && a.every((item, i) => same(item, b[i] as T));
const state = (on: boolean | null) => (on ? "on" : "off");

/**
 * Runs several cursors in stages, handing over the moment the next stage's buttons are there. Within a
 * stage the cursors move together and press one right after another. All buttons are found and checked
 * before the first press, and the screen is read again before each later one: a list that moves a
 * ticked row must not put the next press on another row.
 *
 * Anything that needs the owner's OK is refused here, so it only ever happens as a single tap.
 *
 * A runner runs one plan.
 */
export class PlanRunner {
  private readonly times: PlanTimes;
  private readonly done: string[] = [];
  private app: string | null = null;

  constructor(
    private readonly phone: PlanPhone,
    times: Partial<PlanTimes> = {},
  ) {
    this.times = { ...TIMES, ...times };
  }

  /** `window` is the one in the last picture the model saw, or null if there is none. */
  async run(plan: Plan, window: number | null): Promise<PlanResult> {
    let problem: string | null = null;
    let number = 1;
    try {
      let seen: PlanScreen | null = null;
      if (!plan.stages[0]?.open) {
        seen = await this.read();
        if (seen.window !== window) throw new Stop("The screen changed. Check the newest picture and try again.");
        this.app = seen.info.pkg;
      }
      for (const [i, stage] of plan.stages.entries()) {
        number = i + 1;
        const opened = Boolean(stage.open || (i > 0 && plan.stages[i - 1]?.open));
        const limit = opened ? this.times.openMs : this.times.waitMs;
        await this.stage(stage, plan.note, seen, window, limit, i === plan.stages.length - 1);
        seen = null;
      }
    } catch (error) {
      if (!(error instanceof Stop)) throw error;
      problem = `Stopped in stage ${number} of ${plan.stages.length}: ${error.message}`;
    }
    return { problem, done: this.done };
  }

  private async stage(
    stage: Stage,
    note: string,
    seen: PlanScreen | null,
    window: number | null,
    limit: number,
    last: boolean,
  ): Promise<void> {
    if (stage.open) await this.open(stage.open);
    if (stage.presses.length) await this.press(stage, note, seen, window, limit, last);
    if (stage.type) await this.type(stage.type, note, limit);
    if (stage.enter) await this.search(note, last);
    if (stage.expect && !(await this.until(limit, (s) => containsWords(joinedText(s.info), stage.expect))))
      throw new Stop("The text you expected did not show up.");
  }

  private async open(name: string): Promise<void> {
    if (this.phone.stopped) throw new Stop(INTERRUPTED);
    const pkg = await this.phone.app(name);
    if (pkg === null) throw new Stop(`There is no app called "${name}", or several.`);
    if (PAYMENT_PACKAGES.has(pkg)) throw new Stop("Payment apps are for the owner to use.");
    if (!(await this.phone.open(pkg))) throw new Stop(`"${name}" could not be opened.`);
    this.app = pkg;
    if (!(await this.until(this.times.openMs, () => true))) throw new Stop(`"${name}" did not open.`);
    this.done.push(`opened ${name}`);
  }

  private async press(
    stage: Stage,
    note: string,
    seen: PlanScreen | null,
    window: number | null,
    limit: number,
    last: boolean,
  ): Promise<void> {
    let screen = seen ?? (await this.appeared(stage, limit));
    if (!screen) return; // the field to type in is ready already
    // Positions only mean something on the screen the model saw.
    const placed = screen.window === window;
    const targets: Target[] = [];
    for (const press of stage.presses)
      targets.push({ press, element: this.find(screen, press, placed ? press.at : null, stage) });
    for (const target of targets) {
      const twins = targets.filter((other) => sameElement(other.element, target.element));
      if (twins.length > 1) throw new Stop(`Two cursors were given "${target.press.button}". Use one per button.`);
    }
    for (const target of targets) this.check(screen, target.element, note);

    const todo = targets.filter((target) => {
      const on = target.element.on;
      const already = target.press.on !== null && on === target.press.on;
      if (already) this.done.push(`${target.press.button}: already ${state(on)}`);
      return !already;
    });
    if (!todo.length) return;
    const elements = screen.elements;
    await this.phone.point(
      todo.map(({ press, element }) => [press.cursor, aim(elements, element, centerX(element), centerY(element))]),
    );
    const before: PlanScreen = screen;
    for (const [i, target] of todo.entries()) {
      const press = target.press;
      const first = target.element;
      let element = first;
      // The first was read just before the cursors moved, unless it waited for the model.
      if (i > 0 || seen) {
        screen = await this.read();
        if (screen.window !== before.window)
          throw new Stop(i === 0 ? "The screen changed." : `The screen changed after "${todo[i - 1]?.press.button}".`);
        element = this.find(screen, press, [centerX(first), centerY(first)], stage);
        // Of several with one name, only its place tells which it was.
        const moved = centerX(element) !== centerX(first) || centerY(element) !== centerY(first);
        if (moved && allNamed(screen.elements, press.button).length > 1)
          throw new Stop(`The buttons called "${press.button}" moved.`);
        this.check(screen, element, note);
        if (element.on !== first.on) throw new Stop(`"${press.button}" changed by itself.`);
      }
      if (!(await this.phone.press(press.cursor, element)))
        throw new Stop(`The app refused the press on "${press.button}". Try tap instead.`);
      this.done.push(`${press.button}: pressed`);
    }
    for (const target of todo) if (target.element.on !== null) await this.switched(target.press, target.element);
    // The next stage may use the same name, so it must not find it on the screen that is leaving.
    const opens = todo.some((target) => target.element.on === null);
    if (opens && ((!stage.type && !last) || (stage.type && before.field))) await this.changed(before);
  }

  private async type(text: string, note: string, limit: number): Promise<void> {
    let ready: PlanScreen | null = null;
    const found = await this.until(limit, (screen) => {
      ready = screen;
      return screen.field;
    });
    if (!found || !ready) throw new Stop("No text field was ready for typing.");
    if (mentionsPlaceholder(text)) throw new Stop("Fill saved secrets with type_text, not in a plan.");
    this.allowed(ready, { type: "inputText", text }, null, note);
    if (this.phone.stopped) throw new Stop(INTERRUPTED);
    if (!(await this.phone.type(text))) throw new Stop("The field did not take the text.");
    this.done.push("typed the text");
  }

  private async search(note: string, last: boolean): Promise<void> {
    const before = await this.read();
    this.allowed(before, { type: "enter" }, null, note);
    if (!(await this.phone.search())) throw new Stop("Enter does not search here. If it is safe, use press_enter.");
    this.done.push("pressed Enter");
    if (!last) await this.changed(before);
  }

  private async read(): Promise<PlanScreen> {
    if (this.phone.stopped) throw new Stop(INTERRUPTED);
    const screen = await this.phone.read();
    if (!screen) throw new Stop("The phone can't be used right now.");
    if (this.phone.stopped) throw new Stop(INTERRUPTED);
    return screen;
  }

  /** Polls the plan's app until `test` passes. Between screens there may be nothing to read for a moment. */
  private async until(limit: number, test: (screen: PlanScreen) => boolean): Promise<boolean> {
    const start = performance.now();
    let other = false;
    for (;;) {
      if (this.phone.stopped) throw new Stop(INTERRUPTED);
      const screen = await this.phone.read();
      if (this.phone.stopped) throw new Stop(INTERRUPTED);
      other = screen !== null && screen.info.pkg !== null && screen.info.pkg !== this.app;
      if (screen && !other && screen.window >= 0 && screen.info.readable && test(screen)) return true;
      if (performance.now() - start >= limit) break;
      await sleep(this.times.pollMs);
    }
    if (other) throw new Stop("Another app opened.");
    return false;
  }

  /**
   * The screen once every button of the stage is on it and has stopped moving. Null when the stage
   * only wanted to reach a text field, and that already has the cursor.
   */
  private async appeared(stage: Stage, limit: number): Promise<PlanScreen | null> {
    const start = performance.now();
    let last: PlanScreen | null = null;
    let places: Element[] | null = null;
    let typing = false;
    await this.until(limit, (screen) => {
      last = screen;
      const loose = performance.now() - start >= this.times.exactMs;
      const all = stage.presses.map((press) => this.candidates(screen, press, stage, loose));
      const current = all.some((found) => !found.length) ? null : all.flat();
      const still = current !== null && places !== null && sameList(current, places, sameElement);
      places = current;
      typing = !still && current === null && loose && Boolean(stage.type) && screen.field;
      return still || typing;
    });
    if (typing) return null;
    // Falling through on time says which button is missing.
    if (!last) throw new Stop("The phone can't read this screen.");
    return last;
  }

  private candidates(screen: PlanScreen, press: Press, stage: Stage, loose: boolean): Element[] {
    const same = likely(screen.elements, press.button, loose).filter((e) => e.clickable);
    if (same.length || !loose || !stage.type || stage.presses.length > 1) return same;
    // A search box often shows a hint nobody could guess. If it is the only field, it is the one.
    const fields = screen.elements.filter((e) => e.place === "field" && e.clickable);
    return fields.length === 1 ? fields : [];
  }

  private find(screen: PlanScreen, press: Press, near: Point | null, stage: Stage): Element {
    const exact = this.candidates(screen, press, stage, false);
    const same = exact.length ? exact : this.candidates(screen, press, stage, true);
    if (!same.length) throw new Stop(`There is no button called "${press.button}".`);
    if (same.length > 1 && !near)
      throw new Stop(`There are ${same.length} buttons called "${press.button}". Use tap with a position.`);
    return (near ? nearest(same, near[0], near[1]) : same[0]) as Element;
  }

  private check(screen: PlanScreen, element: Element, note: string): void {
    this.allowed(screen, { type: "click", x: centerX(element), y: centerY(element) }, element, note);
  }

  private allowed(screen: PlanScreen, action: Action, element: Element | null, note: string): void {
    // The model has not seen a later stage's screen, so a private one ends the plan.
    if (sensitivity(screen.info) !== "notSensitive") throw new Stop("This screen is private.");
    const verdict = checkAction(action, screen.info, element?.label ?? null, note, element?.place ?? "button");
    if (verdict.kind === "deny") throw new Stop(verdict.reason);
    if (verdict.kind === "confirm") {
      const what = element ? `"${element.label.slice(0, 60)}"` : "Enter";
      throw new Stop(`${what} needs the owner's OK. Leave it out of the plan and do it by itself.`);
    }
  }

  /** A press on a switch has worked once it shows. It may also leave, like a ticked item in a list. */
  private async switched(press: Press, before: Element): Promise<void> {
    const wanted = press.on ?? !before.on;
    const worked = await this.until(this.times.changeMs, (screen) => {
      const now = allNamed(screen.elements, press.button);
      return !now.length || now.some((e) => e.on === wanted);
    });
    if (!worked) throw new Stop(`"${press.button}" did not turn ${state(wanted)}.`);
  }

  /** Gives a press a moment to show. Some change nothing visible, so this never stops the plan. */
  private async changed(before: PlanScreen): Promise<void> {
    const start = performance.now();
    while (performance.now() - start < this.times.changeMs) {
      const screen = await this.phone.read();
      if (this.phone.stopped) throw new Stop(INTERRUPTED);
      if (
        screen &&
        (screen.window !== before.window ||
          screen.info.pkg !== before.info.pkg ||
          !sameList(screen.elements, before.elements, sameElement) ||
          !sameList(screen.info.texts, before.info.texts, (a, b) => a === b))
      )
        return;
      await sleep(this.times.pollMs);
    }
  }
}
