import { describe, expect, it } from "vitest";
import { type Element, element } from "./elements";
import { type PlanPhone, PlanRunner, type PlanScreen, type Press, type Stage, stageOf } from "./plan-runner";
import { screenInfo } from "./screen-info";

const OPEN = element("open", 0, 0, 0, 0);
const ENTER = element("enter", 0, 0, 0, 0);
const APPS: Record<string, string> = { Spotify: "com.spotify", PhonePe: "com.phonepe.app" };

type After = (phone: Phone, pressed: Element) => void;

/** A shopping app. `after` changes the screen when a button is pressed. */
class Phone implements PlanPhone {
  screen: Element[];
  pkg = "com.shop";
  window = 7;
  extra: string[] = [];
  pressed: string[] = [];
  pointed: string[][] = [];
  typed: string[] = [];
  stopAfter = Number.MAX_SAFE_INTEGER;
  refuse = false;
  field = false;
  searches = true;
  /** What the screen becomes a few readings after something happens, like a real app loading. */
  loading: (() => void) | null = null;
  readings = 0;

  constructor(
    first: Element[],
    public after: After = (phone, e) => phone.toggle(e),
  ) {
    this.screen = first;
  }

  get stopped() {
    return this.pressed.length >= this.stopAfter;
  }
  soon(change: () => void) {
    this.loading = change;
    this.readings = 3;
  }
  toggle(e: Element) {
    this.screen = this.screen.map((it) => (it === e && it.on !== null ? { ...it, on: !it.on } : it));
  }
  async read(): Promise<PlanScreen> {
    if (this.loading && --this.readings <= 0) {
      const change = this.loading;
      this.loading = null;
      change();
    }
    const texts = [...this.screen.map((e) => e.label), ...this.extra];
    return { info: screenInfo(this.pkg, texts), elements: this.screen, window: this.window, field: this.field };
  }
  async point(cursors: Array<[string, [number, number]]>) {
    this.pointed.push(cursors.map(([name]) => name));
  }
  async press(_cursor: string, e: Element) {
    expect(this.screen.includes(e), "Only pressed what is on the screen now").toBe(true);
    if (this.refuse) return false;
    this.pressed.push(e.label);
    this.after(this, e);
    return true;
  }
  async app(name: string) {
    return APPS[name] ?? null;
  }
  async open(pkg: string) {
    this.pkg = pkg;
    this.screen = [];
    this.window += 1;
    this.pressed.push("open");
    this.after(this, OPEN);
    return true;
  }
  async type(text: string) {
    if (this.field) this.typed.push(text);
    return this.field;
  }
  async search() {
    const works = this.field && this.searches;
    if (works) {
      this.pressed.push("enter");
      this.after(this, ENTER);
    }
    return works;
  }
}

const box = (name: string, y: number, on: boolean | null = false) => element(name, 50, y, 950, y + 40, { on });
const milk = box("Milk", 100);
const eggs = box("Eggs", 200);
const next = box("Next", 900, null);
const press = (name: string, extra: Partial<Press> = {}): Press => ({
  cursor: name,
  button: name,
  at: null,
  on: null,
  ...extra,
});
const stage = (...names: string[]) => stageOf({ presses: names.map((name) => press(name)) });
const FAST = { waitMs: 80, openMs: 150, changeMs: 40, exactMs: 30, pollMs: 3 };
const run = (phone: Phone, stages: Stage[], note = "Fill the basket") =>
  new PlanRunner(phone, FAST).run({ stages, note }, 7);

/** Spotify, more or less: the tab and the search box have names that can't be known exactly. */
function spotify(tab = "Search, Tab 2 of 4", hint = "What do you want to listen to?") {
  return new Phone([milk], (phone, e) => {
    if (e.label === "open")
      phone.soon(() => {
        phone.screen = [box("Home, Tab 1 of 4", 900, null), box(tab, 950, null)];
      });
    else if (e.label === tab)
      phone.soon(() => {
        phone.window += 1;
        phone.screen = [{ ...box(hint, 100, null), place: "field" }];
      });
    else if (e.label === hint)
      phone.soon(() => {
        phone.window += 1;
        phone.field = true;
      });
    else if (e.label === "enter")
      phone.soon(() => {
        phone.window += 1;
        phone.field = false;
        phone.screen = [box("Kesariya", 200, null)];
      });
  });
}

const searching = [
  stageOf({ open: "Spotify" }),
  stage("Search"),
  stageOf({ presses: [press("Search box")], type: "Kesariya", enter: true, expect: "Kesariya" }),
];

describe("plan runner", () => {
  it("opens an app and searches in one plan", async () => {
    const phone = spotify();
    const result = await run(phone, searching, "Search for a song on Spotify");
    expect(result.problem).toBeNull();
    expect(phone.pressed).toEqual(["open", "Search, Tab 2 of 4", "What do you want to listen to?", "enter"]);
    expect(phone.typed).toEqual(["Kesariya"]);
    expect(result.done.join()).not.toContain("Kesariya");
  });

  it("needs no press for a field that is ready", async () => {
    const phone = new Phone([milk], (p, e) => {
      if (e.label === "open") p.soon(() => (p.screen = [box("Find", 50, null)]));
      if (e.label === "Find")
        p.soon(() => {
          p.window += 1;
          p.field = true;
          p.screen = [box("Recent", 300, null)];
        });
    });
    const stages = [
      stageOf({ open: "Spotify" }),
      stage("Find"),
      stageOf({ presses: [press("Search box")], type: "Kesariya" }),
    ];
    expect((await run(phone, stages)).problem).toBeNull();
    expect(phone.pressed).toEqual(["open", "Find"]);
    expect(phone.typed).toEqual(["Kesariya"]);
  });

  it("does not press the next screen's name on the old screen", async () => {
    let screens = 0;
    const phone = new Phone([box("Search", 900, null)], (p, e) => {
      if (e.label !== "Search") return;
      p.soon(() => {
        screens += 1;
        p.window += 1;
        p.screen = [box("Search", 100, null)];
      });
    });
    expect((await run(phone, [stage("Search"), stage("Search")])).problem).toBeNull();
    expect(screens).toBe(1);
    expect(phone.pressed).toHaveLength(2);
  });

  it("stops at a wrong guess and says so", async () => {
    const phone = spotify("Explore");
    const result = await run(phone, searching);
    expect(result.problem).toContain("stage 2 of 3");
    expect(result.problem).toContain("Search");
    expect(result.done).toEqual(["opened Spotify"]);
    expect(phone.pressed).toEqual(["open"]);
  });

  it("never opens payment apps or sends", async () => {
    const pay = new Phone([milk]);
    expect((await run(pay, [stageOf({ open: "PhonePe" })])).problem).not.toBeNull();
    expect((await run(pay, [stageOf({ open: "Zomato" })])).problem).not.toBeNull();
    expect(pay.pressed).toEqual([]);
    const chat = Object.assign(new Phone([milk]), { field: true, searches: false });
    expect((await run(chat, [stageOf({ type: "Hello", enter: true })])).problem).toContain("Enter");
    expect(chat.pressed).toEqual([]);
    const secret = Object.assign(new Phone([milk]), { field: true });
    for (const type of ["my pin is 4821", "{{vault:wifi}}"])
      expect((await run(secret, [stageOf({ type })])).problem, type).not.toBeNull();
    expect((await run(new Phone([milk]), [stageOf({ type: "Hello" })])).problem).not.toBeNull();
    expect(secret.typed).toEqual([]);
  });

  it("moves cursors together and runs stages in order", async () => {
    const phone = new Phone([milk, eggs, next], (p, e) => {
      if (e.label !== "Next") return p.toggle(e);
      p.window += 1;
      p.screen = [box("Done", 500, null)];
    });
    const stages = [stage("Milk", "Eggs"), { ...stage("Next"), expect: "Done" }, stage("Done")];
    expect((await run(phone, stages)).problem).toBeNull();
    expect(phone.pressed).toEqual(["Milk", "Eggs", "Next", "Done"]);
    expect(phone.pointed).toEqual([["Milk", "Eggs"], ["Next"], ["Done"]]);
  });

  it("presses the right rows when the list moves them", async () => {
    const phone = new Phone([milk, eggs, box("Bread", 300)], (p, e) => {
      p.screen = p.screen.filter((it) => it !== e).map((row, i) => box(row.label, 100 + 100 * i));
    });
    expect((await run(phone, [stage("Milk", "Eggs", "Bread")])).problem).toBeNull();
    expect(phone.pressed).toEqual(["Milk", "Eggs", "Bread"]);
  });

  it("presses nothing unless the whole stage can be", async () => {
    for (const bad of ["Missing", "Pay now", "Send", "Milk"]) {
      const phone = new Phone([milk, eggs, box("Pay now", 300, null), box("Send", 400, null)]);
      expect((await run(phone, [stage("Milk", bad)])).problem, bad).not.toBeNull();
      expect(phone.pressed, bad).toEqual([]);
    }
    const phone = new Phone([milk, eggs]);
    expect((await new PlanRunner(phone).run({ stages: [stage("Milk")], note: "" }, 6)).problem).not.toBeNull();
    expect(phone.pressed).toEqual([]);
  });

  it("stops the rest on an unexpected screen", async () => {
    const dialog = new Phone([milk, eggs], (p) => {
      p.window += 1;
    });
    const result = await run(dialog, [stage("Milk", "Eggs")]);
    expect(result.problem).toContain("screen changed");
    expect(result.done).toEqual(["Milk: pressed"]);

    const other = new Phone([milk, next], (p, e) => {
      if (e.label === "Next") p.pkg = "com.other";
      else p.toggle(e);
    });
    expect((await run(other, [stage("Next"), stage("Milk")])).problem).toContain("Another app");
    expect(other.pressed).toEqual(["Next"]);

    const secret = new Phone([milk, next], (p) => {
      p.extra = ["Your OTP is 482193"];
    });
    expect((await run(secret, [stage("Next"), stage("Milk")])).problem).toContain("private");
    expect(secret.pressed).toEqual(["Next"]);
  });

  it("makes a stage work before the next starts", async () => {
    const stuck = new Phone([milk, next], () => undefined);
    expect((await run(stuck, [stage("Milk"), stage("Next")])).problem).toContain("did not turn on");
    expect(stuck.pressed).toEqual(["Milk"]);
    const missing = new Phone([milk, next]);
    expect((await run(missing, [{ ...stage("Milk"), expect: "Basket" }, stage("Next")])).problem).toContain("expected");
    expect(missing.pressed).toEqual(["Milk"]);
    expect((await run(Object.assign(new Phone([milk]), { refuse: true }), [stage("Milk")])).problem).not.toBeNull();
  });

  it("leaves switches that are already right", async () => {
    const phone = new Phone([box("Milk", 100, true), eggs]);
    const result = await run(phone, [stageOf({ presses: [press("Milk", { on: true }), press("Eggs", { on: true })] })]);
    expect(result.problem).toBeNull();
    expect(phone.pressed).toEqual(["Eggs"]);
    expect(result.done[0]).toBe("Milk: already on");
  });

  it("can be stopped midway by the owner", async () => {
    const phone = Object.assign(new Phone([milk, eggs]), { stopAfter: 1 });
    expect((await run(phone, [stage("Milk", "Eggs")])).problem).toContain("owner");
    expect(phone.pressed).toEqual(["Milk"]);
  });

  it("needs a position for buttons with the same name", async () => {
    const phone = new Phone([box("Like", 100, null), box("Like", 500, null)]);
    expect((await run(phone, [stage("Like")])).problem).toContain("2 buttons");
    expect((await run(phone, [stageOf({ presses: [press("Like", { at: [500, 510] })] })])).problem).toBeNull();
    const row = new Phone([box("Milk", 100, null), element("Milk", 60, 110, 100, 130, { on: false })]);
    expect((await run(row, [stage("Milk")])).problem).toBeNull();
    const shifting = new Phone([milk, box("Like", 300, null), box("Like", 600, null)], (p) => {
      p.screen = [box("Like", 200, null), box("Like", 500, null)];
    });
    const both = stageOf({ presses: [press("Milk"), press("Like", { at: [500, 320] })] });
    expect((await run(shifting, [both])).problem).toContain("moved");
    expect(shifting.pressed).toEqual(["Milk"]);
    // Positions the model gave are for the screen it saw, not for a later one.
    const later = new Phone([next], (p) => {
      p.window += 1;
      p.screen = [box("Like", 100, null), box("Like", 500, null)];
    });
    const placed = stageOf({ presses: [press("Like", { at: [500, 510] })] });
    expect((await run(later, [stage("Next"), placed])).problem).not.toBeNull();
    expect(later.pressed).toEqual(["Next"]);
  });
});
