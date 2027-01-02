import { pcmToBytes } from "./bytes";
import { WakeBatch, WakeWindow } from "./wake-window";

/** The offline recognizer. One call at a time; the platform owns the native handles. */
export interface WakeDecoder {
  /** Loads the model and primes it with silence. */
  open(grammar: string): Promise<void>;
  /** A new recognizer also discards buffered features and speaker adaptation. */
  reset(): Promise<void>;
  /** The result as JSON once the recognizer reached the end of a phrase, else null. */
  accept(pcm: Uint8Array): Promise<string | null>;
  close(): Promise<void>;
}

// Give both pronunciations more weight than any single competing phrase.
// A keyword-only grammar forces unrelated names into the nearest wake phrase.
const PHRASES = [
  "hey danny",
  "hey dani",
  "[unk]",
  "hey dan",
  "hey daniel",
  "hey denise",
  "hey annie",
  "hey tony",
  "hi",
  "okay",
  "hey johnny",
  "hey donald",
  "hey benny",
  "hey don",
  "hey dad",
  "hey penny",
  "hey donna",
  "hey day",
  "hey denny",
  "hey honey",
  "hey donny",
  "hey daddy",
  "hey sally",
];
export const GRAMMAR = JSON.stringify([
  ...PHRASES,
  ...Array.from({ length: 3 }, () => ["hey dani", "hey danny"]).flat(),
]);

interface Result {
  text: string;
  result?: Array<{ conf?: number }>;
}

// A reconnect must wait for the native teardown of the detector before it.
let previous: Promise<void> = Promise.resolve();

export class HeyDani {
  private readonly window = new WakeWindow();
  private ready = false;

  constructor(
    private readonly decoder: WakeDecoder,
    private readonly now: () => number,
    private readonly events: { onReady(): void; onWake(): void; onFailure(message: string): void },
  ) {
    previous = previous.then(() => this.run());
  }

  setListening(enabled: boolean): void {
    this.window.reset(enabled);
  }

  accept(samples: Int16Array, count: number): void {
    if (this.ready) this.window.accept(samples, count, this.now());
  }

  close(): void {
    this.ready = false;
    this.window.close();
  }

  private async run(): Promise<void> {
    if (this.window.closed) return;
    try {
      await this.decoder.open(GRAMMAR);
      await this.listen();
    } catch {
      if (!this.window.closed) {
        this.close();
        this.events.onFailure("Offline Hey Dani recognition is unavailable.");
      }
    } finally {
      await this.decoder.close().catch(() => undefined);
    }
  }

  private async listen(): Promise<void> {
    let batch = new WakeBatch();
    let initializing = true;
    while (!this.window.closed) {
      // Prepare the first decoder before advertising readiness; don't rebuild during a call.
      if (!initializing && (await this.window.awaitAudio()) === null) return;
      await this.decoder.reset();
      if (initializing) {
        initializing = false;
        if (this.window.closed) return;
        this.ready = true;
        this.events.onReady();
      }
      // A reset during native initialization cannot taint a decoder with no PCM yet.
      const session = await this.window.awaitAudio();
      if (session === null) return;
      while (true) {
        const next = await this.window.take(session, batch);
        if (!next) break;
        batch = next;
        let json: string | null;
        try {
          json = await this.decoder.accept(pcmToBytes(batch.samples.subarray(0, batch.count)));
        } finally {
          batch.clear();
        }
        // Partials can be revised to include extra words or [unk].
        if (json === null) continue;
        const result = JSON.parse(json) as Result;
        const words = result.result;
        if (words?.length !== 2) continue;
        const confidence = Math.min(words[0]?.conf ?? Number.NaN, words[1]?.conf ?? Number.NaN);
        if (this.window.match(session, result.text, confidence, this.now())) {
          if (this.window.confirm(session, this.now())) this.events.onWake();
          break;
        }
      }
    }
  }
}
