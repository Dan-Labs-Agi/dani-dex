const FRAME = 320;
const PRE_ROLL = 10 * FRAME;
const LONG_PAUSE = 75 * FRAME;
const JITTER = 8_000;

/** Frames originate at 16 kHz. Buffer only after wake, while the authenticated socket opens. */
export class VoiceFrames {
  // Cover the 12 s opening deadline plus half a second of BLE delivery jitter.
  private readonly ring = new Int16Array(16_000 * 12 + JITTER);
  private limit = this.ring.length;
  private leading = true;
  private head = 0;
  private previous: number | null = null;
  size = 0;

  get hasFrame(): boolean {
    return this.size >= FRAME;
  }

  append(input: Int16Array, count: number): boolean {
    if (count < 0 || count > input.length) throw new RangeError("count");
    if (count > this.limit - this.size) return false;
    const ring = this.ring;
    const tail = (this.head + this.size) % ring.length;
    const first = Math.min(count, ring.length - tail);
    ring.set(input.subarray(0, first), tail);
    if (first < count) ring.set(input.subarray(first, count), 0);
    if (this.leading) {
      // Keep 200 ms before the first sample above the glasses' quiet floor.
      // Only trim whole frames here; assess longer pauses once at ready().
      let quiet = 0;
      while (quiet < count && (input[quiet] as number) >= -100 && (input[quiet] as number) <= 100) quiet++;
      if (quiet < count) this.leading = false;
      const trim = Math.floor(Math.max(0, this.size + quiet - PRE_ROLL) / FRAME) * FRAME;
      this.head = (this.head + trim) % ring.length;
      this.size -= trim;
    }
    this.size += count;
    return true;
  }

  ready(): void {
    this.leading = false;
    if (this.size >= LONG_PAUSE) this.compactStartup();
    this.tightenLimit();
  }

  // Keep the first 600 ms for end-of-turn detection and the last 200 ms for
  // soft onsets. Never scan live packets or shorten ordinary pauses between words.
  private compactStartup(): void {
    let quiet = 0;
    let start = 0;
    let kept = 0;
    // Include the end boundary so trailing silence is trimmed even without a next word.
    for (let pos = 0; pos <= this.size; pos += FRAME) {
      if (pos + FRAME <= this.size && this.quietFrame((this.head + pos) % this.ring.length)) {
        quiet += FRAME;
        continue;
      }
      if (quiet >= LONG_PAUSE) {
        kept = this.keep(start, pos - quiet + 30 * FRAME, kept);
        start = pos - PRE_ROLL;
      }
      quiet = 0;
    }
    this.size = this.keep(start, this.size, kept);
  }

  // A single sample above 100 is common in room noise. Require low frame
  // power as well as low peaks before treating a sustained run as quiet.
  private quietFrame(start: number): boolean {
    let power = 0;
    for (let i = start; i < start + FRAME; i++) {
      const sample = this.ring[i] as number;
      if (sample < -800 || sample > 800) return false;
      power += sample * sample;
      if (power > 180 * 180 * FRAME) return false;
    }
    return true;
  }

  // Move retained spans forward in logical ring order, including a partial last frame.
  private keep(start: number, end: number, dest: number): number {
    if (start === dest) return end;
    let out = dest;
    for (let pos = start; pos < end; pos += FRAME) {
      const source = (this.head + pos) % this.ring.length;
      const count = Math.min(FRAME, end - pos);
      this.ring.copyWithin((this.head + out) % this.ring.length, source, source + count);
      out += count;
    }
    return out;
  }

  // Return to the four-second live bound as startup speech drains, without
  // rejecting the next mic burst just because setup itself took longer.
  private tightenLimit(): void {
    this.limit = Math.min(this.limit, Math.max(16_000 * 4, this.size + JITTER));
  }

  /** One 20 ms frame as PCM16LE. Interpolate continuously across the 3:2 rate boundary. */
  take(rate: number): Uint8Array {
    if (!this.hasFrame || (rate !== 16_000 && rate !== 24_000)) throw new Error("No frame at this rate");
    const ring = this.ring;
    const head = this.head;
    const bytes = new Uint8Array((rate / 50) * 2);
    let pos = 0;
    const emit = (value: number) => {
      bytes[pos++] = value & 0xff;
      bytes[pos++] = (value >> 8) & 0xff;
    };
    // Both the ring and the read index stay frame-aligned, including across wrap.
    if (rate === 16_000) {
      for (let i = head; i < head + FRAME; i++) emit(ring[i] as number);
    } else {
      let last = this.previous ?? (ring[head] as number);
      for (let i = head; i < head + FRAME; i += 2) {
        const a = ring[i] as number;
        const b = ring[i + 1] as number;
        emit(Math.trunc((2 * last + a) / 3));
        emit(a);
        emit(Math.trunc((a + 2 * b) / 3));
        last = b;
      }
      this.previous = last;
    }
    this.head = (head + FRAME) % ring.length;
    this.size -= FRAME;
    this.tightenLimit();
    return bytes;
  }

  clear(): void {
    this.ring.fill(0);
    this.leading = true;
    this.limit = this.ring.length;
    this.size = 0;
    this.head = 0;
    this.previous = null;
  }
}
