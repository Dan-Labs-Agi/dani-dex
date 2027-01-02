import type { Fields } from "../agent/action-parser";
import { textOf } from "../agent/action-parser";
import type { Action } from "../agent/actions";
import { InvalidAction } from "../agent/actions";
import { judge } from "../agent/cloud-gate";
import { aim, appNamed, describeElements, type Element, findElement, named } from "../agent/elements";
import {
  functionResult,
  type LiveCall,
  parseEvents,
  pictureInput,
  type Shown,
  textInput,
  toRequest,
  withButtons,
} from "../agent/gemini-protocol";
import { type Plan, type PlanPhone, PlanRunner } from "../agent/plan-runner";
import { checkAction } from "../agent/safety-policy";
import type { DashPhone } from "./dash-native";

/** Gemini samples one frame a second and silently drops faster ones. */
const PICTURE_MS = 1050;
/** Time for a new picture to be sampled before the model answers from the old one. */
const SEEN_MS = 400;
const TRIES = 4;
const RETRY_MS = 250;
/** This many actions in a row without a picture means it isn't a passing problem. */
const MAX_MISSES = 3;
const CONFIRM_SETTLE_MS = 600;
const NEAR = 30;

const CHANGED = "The screen changed. Check the newest picture and try again.";
const GONE = "That button is no longer on the screen. Check the newest list and picture.";
const REPEATED =
  "Not repeated: your last tap here already worked. Check the newest picture. If the task is done, " +
  "go on or call finish. If it really needs another tap, call tap again.";
const PRIVATE = "The screen is private, so you can't see or use it. Ask the owner to continue by hand.";
const LATE = "The new picture isn't ready yet. Call wait to get it. The screen is not private.";
const UNREADABLE = "The phone can't read this screen. Go back, or ask the owner to continue by hand.";
const UNSEEN = "You had not seen this screen yet. Check the newest picture and try again.";
const INTERRUPTED = "The owner interrupted. Listen before you act.";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, ms)));

/**
 * Gemini often repeats a tap that already worked, which turns a switch back off. This holds back the
 * first repeat so the model looks again; if it insists, that spot can be tapped freely.
 */
export class RepeatTaps {
  private last: [number, number] | null = null;
  private button = "";
  private insisted = false;

  holdBack(name: string, args: Fields): boolean {
    if (name === "wait") return false;
    if (name !== "tap") {
      this.forget();
      return false;
    }
    const x = Number(args.x);
    const y = Number(args.y);
    const button = textOf(args, "button").trim();
    const same =
      button === this.button &&
      this.last !== null &&
      Math.abs(x - this.last[0]) <= NEAR &&
      Math.abs(y - this.last[1]) <= NEAR;
    if (same && !this.insisted) {
      this.insisted = true;
      return true;
    }
    if (!same) {
      this.last = [x, y];
      this.button = button;
      this.insisted = false;
    }
    return false;
  }

  forget(): void {
    this.last = null;
    this.insisted = false;
  }
}

/** The last picture the model got. */
interface Picture {
  window: number;
  elements: Element[];
}

type Look = { kind: "shown"; jpeg: string; picture: Picture } | { kind: "private" | "missed" };

/** How one provider spells what the driver says to its model. */
export interface Wire {
  picture(jpegBase64: string): string;
  /** A typed task, with what is on the screen it starts from. */
  task(text: string, screen: Shown): string[];
  result(call: LiveCall, problem: string | null, screen: Shown): string[];
}

export const GEMINI_WIRE: Wire = {
  picture: pictureInput,
  task: (text, screen) => [textInput(withButtons(text, screen))],
  result: (call, problem, screen) => [functionResult(call, problem, screen)],
};

export interface DriverHost {
  send(message: string): void;
  /** Ends the session. `problem` is what the model said it could not do. */
  finish(failed: boolean, problem?: string): void;
  /** One action of the model ran. */
  acted?(): void;
}

/**
 * Uses the phone for a voice and vision model through function calls: sends the screen about once a
 * second, runs each call after the safety checks, and answers it once a picture shows the result.
 */
export class PhoneDriver {
  private closed = false;
  private acting = false;
  private interrupted = false;
  private seen: Picture | null = null;
  private private = false;
  private misses = 0;
  private lookedAt = 0;
  private looking: Promise<unknown> = Promise.resolve();
  private calls: Promise<unknown> = Promise.resolve();
  private readonly taps = new RepeatTaps();
  /** Calls queued before an interruption are dropped. */
  private turn = 0;

  constructor(
    private readonly phone: DashPhone,
    private readonly host: DriverHost,
    private readonly wire: Wire = GEMINI_WIRE,
    /** The typed task, or null when the owner's speech is the task. */
    private readonly task: string | null = null,
  ) {}

  async start(): Promise<void> {
    const first = await this.look();
    if (this.task !== null && !this.closed)
      for (const message of this.wire.task(this.task, first)) this.host.send(message);
    while (!this.closed) {
      await sleep(PICTURE_MS);
      if (!this.acting && !this.closed) await this.look(1);
    }
  }

  close(): void {
    this.closed = true;
  }

  receive(message: string): void {
    let events: ReturnType<typeof parseEvents>;
    try {
      events = parseEvents(message);
    } catch {
      this.host.finish(true);
      return;
    }
    for (const event of events) {
      if (event.type === "ended") this.host.finish(event.failed);
      else if (event.type === "interrupted") this.interrupt();
      else if (event.type === "call") this.queue(event);
    }
  }

  /** The owner started talking: what the model asked for before that must not run. */
  interrupt(): void {
    this.interrupted = true;
    this.turn += 1;
  }

  /** Resolves once every call received so far has been answered. */
  async idle(): Promise<void> {
    await this.calls;
  }

  /** Runs a function call after the ones before it. */
  queue(call: LiveCall): void {
    const turn = this.turn;
    this.calls = this.calls.then(async () => {
      if (this.closed) return;
      if (turn !== this.turn) return this.answer(call, INTERRUPTED);
      this.acting = true;
      this.interrupted = false;
      try {
        await this.perform(call);
      } catch {
        this.host.finish(true);
      } finally {
        this.acting = false;
      }
    });
  }

  private answer(call: LiveCall, problem: string | null, screen: Shown = {}): void {
    if (this.closed) return;
    for (const message of this.wire.result(call, problem, screen)) this.host.send(message);
  }

  private async picture(): Promise<Look> {
    const judged = async () => {
      let elements: Element[] = [];
      const { sinceFillMs } = await this.phone.state();
      // The screen right after a saved secret was typed stays on the phone for a moment.
      const filled = sinceFillMs === null ? null : performance.now() - sinceFillMs;
      const sensitivity = await judge(performance.now(), filled, async () => {
        const screen = await this.phone.look(false);
        elements = screen.elements;
        return screen.info;
      });
      return { sensitivity, elements };
    };
    const before = await judged();
    if (before.sensitivity === "sensitive") return { kind: "private" };
    const { window } = await this.phone.state();
    if (window < 0 || before.sensitivity !== "notSensitive") return { kind: "missed" };
    const jpeg = await this.phone.screenshot();
    if (!jpeg) return { kind: "missed" };
    // The picture must not have caught something private that came up while it was taken.
    const after = await judged();
    if (after.sensitivity === "sensitive") return { kind: "private" };
    if (after.sensitivity !== "notSensitive" || (await this.phone.state()).window !== window) return { kind: "missed" };
    return { kind: "shown", jpeg, picture: { window, elements: after.elements } };
  }

  /** Sends the current screen. A picture that fails is tried again, since most causes pass in a moment. */
  private look(tries = TRIES): Promise<Shown> {
    const next = this.looking.then(async (): Promise<Shown> => {
      for (let turn = 0; turn < tries && !this.closed; turn += 1) {
        await sleep(this.lookedAt + PICTURE_MS - performance.now());
        const look = await this.picture().catch((): Look => ({ kind: "missed" }));
        if (look.kind === "shown") {
          if (this.closed) break;
          this.host.send(this.wire.picture(look.jpeg));
          this.lookedAt = performance.now();
          this.seen = look.picture;
          this.private = false;
          this.misses = 0;
          return { jpegBase64: look.jpeg, buttons: describeElements(look.picture.elements) };
        }
        if (look.kind === "private") {
          this.seen = null;
          this.private = true;
          return { problem: PRIVATE };
        }
        if (turn < tries - 1) await sleep(RETRY_MS);
      }
      this.private = false;
      return { problem: this.misses >= MAX_MISSES ? UNREADABLE : LATE };
    });
    this.looking = next.catch(() => undefined);
    return next;
  }

  /** The new screen, once it has stopped changing. */
  private async after(): Promise<Shown> {
    await this.phone.settle();
    const screen = await this.look();
    if (screen.jpegBase64) await sleep(SEEN_MS);
    else this.misses += 1;
    return screen;
  }

  private async perform(call: LiveCall): Promise<void> {
    let request: ReturnType<typeof toRequest>;
    try {
      request = toRequest(call.name, call.args);
    } catch (error) {
      if (!(error instanceof InvalidAction)) throw error;
      return this.answer(call, error.message);
    }
    if (request.type === "finish") {
      this.answer(call, null);
      // A voice session ends because the owner asked, whatever the model thinks of the task.
      const failed = this.task !== null && !request.success;
      this.host.finish(false, failed ? request.summary || "Dash couldn’t finish the task" : undefined);
      return;
    }
    if (request.type === "run") {
      this.taps.forget();
      const unseen = !this.seen && !request.plan.stages[0]?.open;
      const result = unseen
        ? { problem: this.private ? PRIVATE : UNSEEN, done: [] }
        : await this.run(request.plan, this.seen);
      const screen = await this.after();
      if (result.done.length) this.host.acted?.();
      return this.answer(call, result.problem, { ...screen, done: result.done });
    }
    // Leaving a private screen is fine; touching what the model can't see is not.
    const { action } = request;
    const leaving = action.type === "home" || action.type === "back" || action.type === "wait";
    let problem: string | null;
    if (!this.seen && !leaving) problem = this.private ? PRIVATE : UNSEEN;
    else if (this.taps.holdBack(call.name, call.args)) problem = REPEATED;
    else {
      problem = await this.act(action, request.note, request.button, this.seen);
      if (problem !== null) this.taps.forget();
      else if (action.type !== "wait") this.host.acted?.();
    }
    const screen = await this.after();
    this.answer(call, problem, screen);
  }

  /**
   * Runs one action. `seen` is the last picture the model got, and `button` the name of what it wants
   * to touch, which beats its guess of where that is. Every rule here comes from the phone's own
   * reading of the screen, never from the model. Returns why it did not run, or null.
   */
  async act(wanted: Action, note: string, button: string, seen: Picture | null): Promise<string | null> {
    const leaving = wanted.type === "home" || wanted.type === "back" || wanted.type === "wait";
    const moved = async () => !leaving && seen?.window !== (await this.phone.state()).window;
    if (this.closed) return "The session ended";
    if ((await this.phone.state()).locked) return "The phone is locked. Wait for the owner to unlock it.";
    if (await moved()) return CHANGED;
    if (note) await this.phone.announce(note);
    const now = await this.phone.look(false);
    // Reading takes a moment, and the screen may have moved on.
    if (this.closed) return "The session ended";
    if (await moved()) return CHANGED;
    let action = this.aimed(wanted, button, seen, now.elements);
    if (!action) return GONE;
    const before = await this.touched(action);
    const verdict = checkAction(action, now.info, before?.label ?? null, note, before?.place ?? "button");
    if (verdict.kind === "deny") return verdict.reason;
    if (verdict.kind === "confirm") {
      const { app } = await this.phone.state();
      if (!(await this.phone.confirm(verdict.reason))) return "The owner said no";
      await sleep(CONFIRM_SETTLE_MS);
      if (this.closed) return "The session ended";
      // The owner approved this button, so it must still be the one under the tap.
      action = this.aimed(wanted, button, seen, (await this.phone.look(false)).elements);
      if (!action) return CHANGED;
      const current = await this.phone.state();
      const still = await this.touched(action);
      if (current.window < 0 || current.app !== app) return CHANGED;
      if (still?.label !== before?.label || still?.place !== before?.place) return CHANGED;
    }
    if (this.closed) return "The session ended";
    return (await this.phone.execute(JSON.stringify(action))) ? null : "The phone refused that action here";
  }

  /** Moves a tap onto the button it names. Null when the model saw that button and it is gone now. */
  private aimed(action: Action, button: string, seen: Picture | null, now: Element[]): Action | null {
    if (action.type !== "click" && action.type !== "doubleTap" && action.type !== "longPress") return action;
    const found = findElement(now, button, action.x, action.y);
    if (!found) return seen && named(seen.elements, button) ? null : action;
    const [x, y] = aim(now, found, action.x, action.y);
    return { ...action, x, y };
  }

  private async touched(action: Action) {
    if (action.type !== "click" && action.type !== "doubleTap" && action.type !== "longPress") return null;
    return this.phone.touchedAt(action.x, action.y);
  }

  /** Runs a plan with several cursors. `PlanRunner` holds the rules; this only reads, shows and presses. */
  private async run(plan: Plan, seen: Picture | null) {
    if (plan.note) await this.phone.announce(plan.note);
    const phone = this.phone;
    let elements: Element[] = [];
    const stopped = () => this.closed || this.interrupted;
    const plans: PlanPhone = {
      get stopped() {
        return stopped();
      },
      async read() {
        const state = await phone.state();
        if (state.locked || state.window < 0) return null;
        // A press may have just changed the screen, so an old copy of it won't do.
        const screen = await phone.look(true);
        elements = screen.elements;
        return screen;
      },
      point: (cursors) =>
        phone.point(
          cursors.map(([name]) => name),
          cursors.map(([, at]) => at[0]),
          cursors.map(([, at]) => at[1]),
        ),
      async press(cursor, element) {
        const index = elements.indexOf(element);
        return index >= 0 && phone.press(cursor, index);
      },
      app: async (name) => appNamed(await phone.apps(), name),
      open: (pkg) => phone.open(pkg),
      type: (text) => phone.type(text),
      search: () => phone.search(),
    };
    try {
      return await new PlanRunner(plans).run(plan, seen?.window ?? null);
    } finally {
      await phone.leaveCursors();
    }
  }
}
