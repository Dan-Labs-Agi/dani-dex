const FRAME = 320; // 20 ms at 16 kHz
// Measured on Dan glasses: room noise ~250-400, the wearer's speech peaks ~6,000-22,000.
const MIN_LEVEL = 1_500;
const START_FRAMES = 3; // 60 ms of speech starts an utterance
const PREROLL_FRAMES = 15; // keep 300 ms before it
const END_FRAMES = 40; // 800 ms of quiet ends it
const MIN_VOICED = 12; // ignore clicks and coughs shorter than ~240 ms
const MAX_FRAMES = 600; // 12 s cap

/** Short spoken feedback: the first sentence, at most a dozen words. */
export function shorten(line: string): string {
  const clean = line.replace(/\s+/g, " ").trim();
  const first = /^(.+?[.!?])(\s|$)/.exec(clean)?.[1] ?? clean;
  const words = first.split(" ");
  return words.length <= 12
    ? first
    : `${words
        .slice(0, 12)
        .join(" ")
        .replace(/[,;:]+$/, "")}.`;
}

/**
 * Speaks short feedback lines in the glasses with Fish Audio, one at a time and in order.
 * Repeats are dropped and a backlog keeps only the newest lines.
 */
export class FishAnnouncer {
  private queue: string[] = [];
  private busy = false;
  private lastLine: string | null = null;
  private generation = 0;
  private speakingUntil = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly speak: (line: string) => Promise<Int16Array>,
    private readonly play: (pcm: Int16Array) => void,
    private readonly now: () => number,
  ) {}

  /** True while a line plays (plus a short tail), so the mic can ignore the glasses' own voice. */
  get speaking(): boolean {
    return this.busy || this.now() < this.speakingUntil;
  }

  say(line: string): void {
    const text = shorten(line);
    if (!text || text === this.lastLine || text === this.queue.at(-1)) return;
    this.lastLine = text;
    while (this.queue.length >= 3) this.queue.shift();
    this.queue.push(text);
    this.pump();
  }

  close(): void {
    this.generation++;
    this.queue = [];
    this.lastLine = null;
    this.busy = false;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private pump(): void {
    if (this.busy) return;
    const line = this.queue.shift();
    if (line === undefined) return;
    this.busy = true;
    const run = this.generation;
    void this.speak(line)
      .catch(() => null)
      .then((pcm) => {
        if (run !== this.generation) return;
        if (!pcm?.length) {
          this.busy = false;
          return this.pump();
        }
        this.play(pcm);
        const ms = Math.floor(pcm.length / 16);
        this.speakingUntil = this.now() + ms + 700;
        // Let this line finish before the next, so feedback stays in step with the screen.
        this.timer = setTimeout(() => {
          if (run !== this.generation) return;
          this.busy = false;
          this.pump();
        }, ms + 150);
      });
  }
}

/**
 * Always-on listening on the glasses microphone: a simple energy detector cuts each spoken
 * request out of the 16 kHz stream, and Fish Audio transcribes it.
 */
export class FishListener {
  private readonly frame = new Int16Array(FRAME);
  private filled = 0;
  private preroll: Int16Array[] = [];
  private speech: Int16Array[] | null = null;
  private run = 0;
  private silent = 0;
  private voiced = 0;
  private noise = 300;
  private transcribing = false;
  private generation = 0;

  constructor(
    private readonly transcribe: (pcm: Int16Array) => Promise<string>,
    private readonly onText: (text: string) => void,
  ) {}

  accept(pcm: Int16Array, count: number): void {
    if (this.transcribing) return;
    let i = 0;
    while (i < count) {
      const take = Math.min(FRAME - this.filled, count - i);
      this.frame.set(pcm.subarray(i, i + take), this.filled);
      this.filled += take;
      i += take;
      if (this.filled === FRAME) {
        this.filled = 0;
        this.onFrame(this.frame.slice());
      }
    }
  }

  /** Drops any partial utterance, e.g. while the phone is busy or the glasses speak. */
  reset(): void {
    this.speech = null;
    this.preroll = [];
    this.filled = 0;
    this.run = 0;
  }

  close(): void {
    this.generation++;
    this.reset();
  }

  private onFrame(samples: Int16Array): void {
    let sum = 0;
    for (let i = 0; i < samples.length; i++) sum += (samples[i] as number) * (samples[i] as number);
    const rms = Math.sqrt(sum / samples.length);
    const loud = rms > Math.max(MIN_LEVEL, this.noise * 4);
    const current = this.speech;
    if (!current) {
      if (!loud) this.noise = this.noise * 0.97 + rms * 0.03;
      this.preroll.push(samples);
      while (this.preroll.length > PREROLL_FRAMES) this.preroll.shift();
      this.run = loud ? this.run + 1 : 0;
      if (this.run >= START_FRAMES) {
        this.speech = this.preroll;
        this.preroll = [];
        this.silent = 0;
        this.voiced = this.run;
      }
      return;
    }
    current.push(samples);
    if (loud) {
      this.silent = 0;
      this.voiced++;
    } else this.silent++;
    if (this.silent >= END_FRAMES || current.length >= MAX_FRAMES) this.finish(current);
  }

  private finish(frames: Int16Array[]): void {
    const enough = this.voiced >= MIN_VOICED;
    this.reset();
    if (!enough) return;
    const audio = new Int16Array(frames.length * FRAME);
    frames.forEach((frame, n) => {
      audio.set(frame, n * FRAME);
    });
    this.transcribing = true;
    const run = this.generation;
    void this.transcribe(audio)
      .catch(() => null)
      .then((text) => {
        this.transcribing = false;
        if (run === this.generation && text?.trim()) this.onText(text);
      });
  }
}
