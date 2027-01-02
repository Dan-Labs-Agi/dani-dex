export const TASK_LIFETIME_MS = 90_000;
const START_TIMEOUT_MS = 40_000;
const STUCK_MS = 60_000;
const STEP_PHRASES = ["Okay, done.", "Done, next.", "Okay, got it.", "Done."];

/** What a transcribed sentence from the always-on microphone means. */
export type Heard = { kind: "stop" } | { kind: "greeting" } | { kind: "nothing" } | { kind: "request"; text: string };

const WAKE = /^\s*(hey|hi|okay|ok)?[ ,]*(dani|danny|dany|daniel|dan)\b[ ,.!?]*/i;
// Words that never make a phone request on their own: greetings, fillers, the glasses' name.
const FILLERS = new Set(
  (
    "hey hi hello hallo ok okay yes yeah yep no nope thanks thank you hmm hm uh um ah oh bye good morning night " +
    "dani danny dany dan daniel so well right cool nice great the a and"
  ).split(" "),
);
const GREETINGS = new Set(["hey", "hi", "hello", "dani", "danny", "dany", "dan"]);
const STOP_WORDS = /^\W*(please\s+)?(stop|cancel|stop it|cancel it|that's enough|never ?mind)\b/i;

export function interpretHeard(text: string, taskRunning: boolean): Heard {
  // "Hey Dani" is the glasses' name, not part of the request.
  const request = text
    .trim()
    .replace(WAKE, "")
    .trim()
    .replace(/^[,.! ]+/, "")
    .trim();
  if (taskRunning) return STOP_WORDS.test(request) ? { kind: "stop" } : { kind: "nothing" };
  if (!request && WAKE.test(text)) return { kind: "greeting" };
  const words = request
    .toLowerCase()
    .split(/[^a-z0-9']+/)
    .filter(Boolean);
  if (words.length === 0) return { kind: "nothing" };
  if (words.every((word) => FILLERS.has(word))) {
    return words.some((word) => GREETINGS.has(word)) ? { kind: "greeting" } : { kind: "nothing" };
  }
  // Skip noise and one-word fragments so only real requests start a task.
  if ((request.match(/\p{L}/gu)?.length ?? 0) < 4 || words.length < 2) return { kind: "nothing" };
  return { kind: "request", text: request };
}

export interface PhoneTaskHost {
  now(): number;
  post(delayMs: number, run: () => void): void;
  remove(run: () => void): void;
  say(line: string): void;
  speaking(): boolean;
  /** A task uses the microphone and speaker of the phone, so the conversation ends first. */
  endConversation(): void;
  /** Returns false when the app is not there to run it. */
  start(text: string): boolean;
  stop(): void;
  changed(): void;
}

/**
 * The life of a phone task asked for on the glasses. Something else does the task (the app); this
 * follows it and speaks short feedback.
 */
export class PhoneTasks {
  private proposal: { text: string; expiresAt: number } | null = null;
  private runningTask: string | null = null;
  private hasStarted = false;
  private lastStepAt = 0;
  private lastApp: string | null = null;
  private stepPhrase = 0;
  private stopLine: string | null = null;

  /** True when the app can run a task. Without it the voice offers none. */
  available = false;

  constructor(private readonly host: PhoneTaskHost) {}

  get running(): string | null {
    return this.runningTask;
  }

  /** Asked for, and not yet moving on the phone. */
  get starting(): boolean {
    return this.runningTask !== null && !this.hasStarted;
  }

  private get valid(): boolean {
    return this.proposal !== null && this.host.now() < this.proposal.expiresAt;
  }

  get pendingText(): string | null {
    return this.valid ? (this.proposal?.text ?? null) : null;
  }

  private readonly expire = () => this.decline();

  private readonly startTimeout = () => {
    if (this.starting) this.abandon("I couldn't start that on the phone.");
  };

  private readonly stuckCheck = () => {
    if (this.runningTask === null) return;
    if (this.hasStarted && this.host.now() - this.lastStepAt > STUCK_MS) {
      return this.stopRunning("I got stuck, so I stopped.");
    }
    this.host.post(10_000, this.stuckCheck);
  };

  /** `auto` runs the task at once; otherwise the user reviews it on the phone first. */
  propose(text: string, auto: boolean): boolean {
    if (!this.available || this.runningTask !== null || this.valid) return false;
    this.decline();
    this.proposal = { text, expiresAt: this.host.now() + TASK_LIFETIME_MS };
    this.host.post(TASK_LIFETIME_MS, this.expire);
    if (auto) this.approve();
    else this.host.changed();
    return true;
  }

  /** Runs the task that waits, unless it expired. */
  approve(): void {
    const task = this.proposal;
    if (!task) return;
    if (!this.valid) {
      this.decline();
      return;
    }
    this.decline();
    this.host.endConversation();
    this.runningTask = task.text;
    this.hasStarted = false;
    this.lastApp = null;
    this.stopLine = null;
    if (!this.host.start(task.text)) {
      this.abandon("Open the glasses screen on the phone first.");
      return;
    }
    this.host.say("On it.");
    // If the phone never starts the task (prompt cancelled, phone locked), listen again.
    this.host.post(START_TIMEOUT_MS, this.startTimeout);
    this.host.post(10_000, this.stuckCheck);
    this.host.changed();
  }

  decline(): void {
    this.host.remove(this.expire);
    this.proposal = null;
    this.host.changed();
  }

  started(): void {
    if (this.runningTask === null) return;
    this.hasStarted = true;
    this.lastStepAt = this.host.now();
    this.host.remove(this.startTimeout);
  }

  /** One action finished: say which app opened, or a short "done". */
  step(app: string | null): void {
    if (this.runningTask === null) return;
    this.started();
    this.host.post(900, () => {
      if (this.runningTask === null || this.host.speaking()) return;
      if (app !== null && app !== this.lastApp) {
        this.lastApp = app;
        this.host.say(`Okay, ${app} is open.`);
      } else {
        this.host.say(STEP_PHRASES[this.stepPhrase++ % STEP_PHRASES.length] as string);
      }
    });
  }

  ended(reason: string | null): void {
    if (this.runningTask === null) return;
    const line =
      this.stopLine ?? (reason === null ? "Okay, that's done." : `Couldn't finish that. ${reason.slice(0, 40)}.`);
    this.finish(line);
  }

  cancelled(): void {
    this.abandon("Okay, cancelled.");
  }

  stopRunning(line: string): void {
    if (this.runningTask === null) return;
    if (!this.hasStarted) {
      this.abandon(line);
      return;
    }
    this.stopLine = line;
    this.host.stop();
  }

  private abandon(line: string): void {
    if (this.runningTask === null) return;
    this.host.stop();
    this.finish(line);
  }

  private finish(line: string): void {
    this.host.remove(this.startTimeout);
    this.host.remove(this.stuckCheck);
    this.runningTask = null;
    this.stopLine = null;
    this.host.say(line);
    this.host.changed();
  }
}
