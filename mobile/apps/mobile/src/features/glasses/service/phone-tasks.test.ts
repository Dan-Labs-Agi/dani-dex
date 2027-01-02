import { beforeEach, describe, expect, it } from "vitest";
import { interpretHeard, type PhoneTaskHost, PhoneTasks, TASK_LIFETIME_MS } from "./phone-tasks";

class Phone implements PhoneTaskHost {
  time = 0;
  appThere = true;
  stops = 0;
  said: string[] = [];
  started: string[] = [];
  private timers: { at: number; run: () => void }[] = [];

  now = () => this.time;
  post = (delayMs: number, run: () => void) => void this.timers.push({ at: this.time + delayMs, run });
  remove = (run: () => void) => {
    this.timers = this.timers.filter((timer) => timer.run !== run);
  };
  say = (line: string) => void this.said.push(line);
  speaking = () => false;
  endConversation = () => {};
  start = (text: string) => {
    if (this.appThere) this.started.push(text);
    return this.appThere;
  };
  stop = () => void this.stops++;
  changed = () => {};

  advance(ms: number): void {
    const end = this.time + ms;
    for (;;) {
      const next = this.timers.filter((timer) => timer.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      this.timers.splice(this.timers.indexOf(next), 1);
      this.time = next.at;
      next.run();
    }
    this.time = end;
  }
}

let phone: Phone;
let tasks: PhoneTasks;

beforeEach(() => {
  phone = new Phone();
  tasks = new PhoneTasks(phone);
  tasks.available = true;
});

describe("phone tasks from the glasses", () => {
  it("splits heard sentences into greetings, stops and requests", () => {
    expect(interpretHeard("Hey Dani.", false).kind).toBe("greeting");
    expect(interpretHeard("um, okay", false).kind).toBe("nothing");
    expect(interpretHeard("settings", false).kind).toBe("nothing");
    expect(interpretHeard("Hey Danny, open the settings", false)).toMatchObject({
      kind: "request",
      text: "open the settings",
    });
    expect(interpretHeard("Dani, please stop", true).kind).toBe("stop");
    expect(interpretHeard("open the settings", true).kind).toBe("nothing");
  });

  it("proposes nothing without an app that can run it", () => {
    tasks.available = false;
    expect(tasks.propose("open maps", true)).toBe(false);
    expect(phone.said).toEqual([]);
  });

  it("expires a reviewed task after ninety seconds", () => {
    expect(tasks.propose("open maps", false)).toBe(true);
    expect(tasks.pendingText).toBe("open maps");
    phone.advance(TASK_LIFETIME_MS);
    expect(tasks.pendingText).toBeNull();
    tasks.approve();
    expect(phone.started).toEqual([]);
  });

  it("abandons a task that never starts", () => {
    tasks.propose("open maps", true);
    phone.advance(40_000);
    expect(tasks.running).toBeNull();
    expect(phone.said).toEqual(["On it.", "I couldn't start that on the phone."]);
  });

  it("speaks the steps and stops a quiet task", () => {
    tasks.propose("open maps", true);
    tasks.started();
    tasks.step("Maps");
    phone.advance(900);
    tasks.step("Maps");
    phone.advance(900);
    phone.advance(80_000);
    expect(phone.stops).toBe(1);
    tasks.ended(null);
    expect(phone.said).toEqual(["On it.", "Okay, Maps is open.", "Okay, done.", "I got stuck, so I stopped."]);
    expect(tasks.running).toBeNull();
  });

  it("says so when the app is missing", () => {
    phone.appThere = false;
    tasks.propose("open maps", true);
    expect(tasks.running).toBeNull();
    expect(phone.said).toEqual(["Open the glasses screen on the phone first."]);
  });
});
