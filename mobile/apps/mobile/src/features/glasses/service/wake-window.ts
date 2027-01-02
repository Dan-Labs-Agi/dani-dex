/** At most half a second of pending 16 kHz PCM. */
export class WakeBatch {
  readonly samples = new Int16Array(8_000);
  count = 0;

  clear(): void {
    this.samples.fill(0, 0, this.count);
    this.count = 0;
  }
}

/** Decoder-only: keep 160 ms of squared amplitudes, not the original microphone samples. */
class QuietTail {
  private readonly squares = new Float64Array((16_000 * 160) / 1_000);
  private session = -1;
  private next = 0;
  private full = false;
  private energy = 0;

  get quiet(): boolean {
    return this.full && this.energy <= 800 * 800 * this.squares.length;
  }

  append(generation: number, batch: WakeBatch): void {
    if (this.session !== generation) {
      this.session = generation;
      this.next = 0;
      this.full = false;
      this.energy = 0;
    }
    for (let i = Math.max(0, batch.count - this.squares.length); i < batch.count; i++) {
      const sample = batch.samples[i] as number;
      const square = sample * sample;
      if (this.full) this.energy -= this.squares[this.next] as number;
      this.energy += square;
      this.squares[this.next++] = square;
      if (this.next === this.squares.length) {
        this.next = 0;
        this.full = true;
      }
    }
  }
}

type State = "stopped" | "listening" | "waking" | "closed";

/** One writer (the microphone) and one decoder, which waits for audio without polling. */
export class WakeWindow {
  private readonly tail = new QuietTail();
  private pending = new WakeBatch();
  private state: State = "stopped";
  private lastAudio = -1;
  private batchAudio = -1;
  private generation = 0;
  private waiters: Array<() => void> = [];

  get closed(): boolean {
    return this.state === "closed";
  }

  private notify(): void {
    const waiting = this.waiters;
    this.waiters = [];
    for (const wake of waiting) wake();
  }

  private wait(): Promise<void> {
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  reset(enabled: boolean): void {
    this.resetState(enabled ? "listening" : "stopped");
  }

  close(): void {
    this.resetState("closed");
  }

  private resetState(next: State, keepPending = false): void {
    // Even a same-mode reset must fence any queued or in-flight audio.
    if (this.closed || (this.state === next && this.lastAudio < 0)) return;
    this.generation++;
    this.state = next;
    if (!keepPending) this.pending.clear();
    if (this.pending.count === 0) this.lastAudio = -1;
    this.batchAudio = -1;
    this.notify();
  }

  accept(samples: Int16Array, count: number, now: number): void {
    if ((this.state !== "listening" && this.state !== "waking") || count === 0) return;
    if (count < 1 || count > Math.min(samples.length, this.pending.samples.length)) {
      this.resetState("listening");
      return;
    }
    // Never splice a stalled or overrun stream into a half-decoded phrase.
    if (
      (this.lastAudio >= 0 && now - this.lastAudio > 500) ||
      count > this.pending.samples.length - this.pending.count
    ) {
      // A posted wake belongs to the completed batch, not the queue behind it.
      if (this.state === "waking") this.pending.clear();
      else this.resetState("listening");
    }
    this.pending.samples.set(samples.subarray(0, count), this.pending.count);
    this.pending.count += count;
    this.lastAudio = now;
    if (this.state === "waking") return;
    this.notify();
  }

  /** The generation of the audio that waits, or null once closed. */
  async awaitAudio(): Promise<number | null> {
    while (!this.closed && (this.state !== "listening" || this.pending.count === 0)) await this.wait();
    return this.closed ? null : this.generation;
  }

  /** Swap buffers to give the decoder exclusive use of the valid prefix. */
  async take(session: number, spare: WakeBatch): Promise<WakeBatch | null> {
    while (session === this.generation && this.state === "listening" && this.pending.count === 0) await this.wait();
    if (session !== this.generation || this.state !== "listening") return null;
    // The single decoder owns this timestamp until it takes another batch.
    this.batchAudio = this.lastAudio;
    const batch = this.pending;
    this.pending = spare;
    // Don't include newer PCM queued while Vosk is decoding this batch.
    this.tail.append(session, batch);
    return batch;
  }

  private fresh(now: number): boolean {
    return this.batchAudio >= 0 && now - this.batchAudio >= 0 && now - this.batchAudio <= 500;
  }

  match(session: number, finalText: string, confidence: number, now: number): boolean {
    if (session !== this.generation || this.state !== "listening" || !this.fresh(now)) return false;
    if (!this.tail.quiet || !(confidence >= 0.75 && confidence <= 1)) return false;
    if (finalText !== "hey dani" && finalText !== "hey danny") return false;
    // Hold newer PCM for a fresh decoder if the callback expires.
    this.state = "waking";
    return true;
  }

  /** Recheck after dispatch. A delayed callback must not open a cloud session. */
  confirm(session: number, now: number): boolean {
    if (session !== this.generation || this.state !== "waking") return false;
    const fresh = this.fresh(now);
    this.resetState(fresh ? "stopped" : "listening", !fresh);
    return fresh;
  }
}
