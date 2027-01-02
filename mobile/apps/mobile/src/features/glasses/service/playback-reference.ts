import { Adpcm, FRAME_SAMPLES, HEADER_BYTES } from "./audio";

const SIZE = 16_384;
const MASK = SIZE - 1;
const PROBES = FRAME_SAMPLES / 8;
/** A search of at most this much history is cheap enough to run on every frame. */
const SHORT_HISTORY = SIZE / 4;
/** After a full search finds no echo, this many frames go by before the next one. */
const SEARCH_REST = 3;
/** How far the echo may drift from where the frame before says it is. */
const DRIFT = 2;

interface Flush {
  number: number;
  position: number;
}

/**
 * The glasses' hardware gate silences the entire mic. In duplex mode instead remove
 * only a strongly correlated, delayed copy of audio actually submitted to SPK.
 */
export class PlaybackReference {
  // The ring, followed by a second copy of it, so that the search reads past the end without masking.
  private readonly history = new Int16Array(SIZE * 2);
  private readonly decoder = new Adpcm();
  private readonly frame = new Int16Array(FRAME_SAMPLES);
  // Visit every phase of an eight-sample cycle without increasing the search budget.
  private readonly probes = Int32Array.from({ length: PROBES }, (_, i) => i * 8 + ((i * 3) & 7));
  private readonly wanted = new Float64Array(PROBES);
  // The probe power of a window never changes while the window is in the ring, so it is computed
  // once per window. The search then only correlates, which halves its cost on an interpreter.
  private readonly powerAt = new Float64Array(SIZE / 2).fill(-1);
  private readonly power = new Float64Array(SIZE / 2);
  private samples = 0;
  private length = 0;
  private lastSent = 0;
  private establishedGain = 0;
  private gainStart = -1;
  // Microphone and speaker share the glasses' clock, so an echo moves on with every frame. Once
  // found, it is looked for there first, and the search over the whole second is left for a miss.
  private expected = -1;
  private rest = 0;
  // CTRL notifications are ordered but may trail several successful GATT writes.
  private flushes: Flush[] = [];
  private submitted = 0;
  private confirmed = 0;

  private get end(): number {
    return this.samples & MASK;
  }

  clear(): void {
    this.length = 0;
    this.samples = 0;
    this.gainStart = -1;
    this.expected = -1;
    this.rest = 0;
    this.flushes = [];
    this.submitted = 0;
    this.confirmed = 0;
    this.history.fill(0);
    this.frame.fill(0);
    this.powerAt.fill(-1);
  }

  flushSent(): void {
    this.submitted++;
    // Only distinct boundaries still in the ring need storage, even if ACKs are lost.
    while (this.flushes.length > 0 && (this.flushes[0] as Flush).position <= this.samples - this.length) {
      this.flushes.shift();
    }
    if (this.length > 0 && this.flushes.at(-1)?.position !== this.samples) {
      this.flushes.push({ number: this.submitted, position: this.samples });
    }
  }

  flushConfirmed(): void {
    if (this.confirmed === this.submitted) return;
    this.confirmed++;
    const first = this.flushes[0];
    if (first?.number !== this.confirmed) return;
    this.flushes.shift();
    const newer = this.samples - first.position;
    if (newer < this.length) this.length = newer;
  }

  remember(packet: Uint8Array, now: number): void {
    if (now - this.lastSent > 800) this.length = 0;
    this.lastSent = now;
    this.decoder.decodePacket(packet, this.frame);
    const count = (packet.length - HEADER_BYTES) * 2;
    for (let i = 0; i < count; i++) {
      const at = this.end;
      this.history[at] = this.history[at + SIZE] = this.frame[i] as number;
      this.samples++;
    }
    this.length = Math.min(this.length + count, SIZE);
  }

  /** The delay whose window correlates best, as the ring offset of its first sample. */
  private search(count: number, minimumEnergy: number): { candidate: number; best: number } {
    const { history, probes, wanted, powerAt, power, length, samples } = this;
    const end = this.end;
    let candidate = end - count;
    let best = 0;
    // Written out, not looped: this runs for some 8,000 delays on every microphone frame, and an
    // interpreter without a compiler spends half of a loop on the loop itself.
    const w0 = wanted[0] as number;
    const w1 = wanted[1] as number;
    const w2 = wanted[2] as number;
    const w3 = wanted[3] as number;
    const w4 = wanted[4] as number;
    const w5 = wanted[5] as number;
    const w6 = wanted[6] as number;
    const w7 = wanted[7] as number;
    const w8 = wanted[8] as number;
    const w9 = wanted[9] as number;
    const w10 = wanted[10] as number;
    const w11 = wanted[11] as number;
    const w12 = wanted[12] as number;
    const w13 = wanted[13] as number;
    const w14 = wanted[14] as number;
    const w15 = wanted[15] as number;
    const w16 = wanted[16] as number;
    const w17 = wanted[17] as number;
    const w18 = wanted[18] as number;
    const w19 = wanted[19] as number;
    const w20 = wanted[20] as number;
    const w21 = wanted[21] as number;
    const w22 = wanted[22] as number;
    const w23 = wanted[23] as number;
    const w24 = wanted[24] as number;
    const w25 = wanted[25] as number;
    const w26 = wanted[26] as number;
    const w27 = wanted[27] as number;
    const w28 = wanted[28] as number;
    const w29 = wanted[29] as number;
    const w30 = wanted[30] as number;
    const w31 = wanted[31] as number;
    const w32 = wanted[32] as number;
    const w33 = wanted[33] as number;
    const w34 = wanted[34] as number;
    const w35 = wanted[35] as number;
    const w36 = wanted[36] as number;
    const w37 = wanted[37] as number;
    const w38 = wanted[38] as number;
    const w39 = wanted[39] as number;
    for (let delay = count; delay <= length; delay += 2) {
      const offset = end - delay;
      const at = offset & MASK;
      const corr =
        w0 * (history[at + 0] as number) +
        w1 * (history[at + 11] as number) +
        w2 * (history[at + 22] as number) +
        w3 * (history[at + 25] as number) +
        w4 * (history[at + 36] as number) +
        w5 * (history[at + 47] as number) +
        w6 * (history[at + 50] as number) +
        w7 * (history[at + 61] as number) +
        w8 * (history[at + 64] as number) +
        w9 * (history[at + 75] as number) +
        w10 * (history[at + 86] as number) +
        w11 * (history[at + 89] as number) +
        w12 * (history[at + 100] as number) +
        w13 * (history[at + 111] as number) +
        w14 * (history[at + 114] as number) +
        w15 * (history[at + 125] as number) +
        w16 * (history[at + 128] as number) +
        w17 * (history[at + 139] as number) +
        w18 * (history[at + 150] as number) +
        w19 * (history[at + 153] as number) +
        w20 * (history[at + 164] as number) +
        w21 * (history[at + 175] as number) +
        w22 * (history[at + 178] as number) +
        w23 * (history[at + 189] as number) +
        w24 * (history[at + 192] as number) +
        w25 * (history[at + 203] as number) +
        w26 * (history[at + 214] as number) +
        w27 * (history[at + 217] as number) +
        w28 * (history[at + 228] as number) +
        w29 * (history[at + 239] as number) +
        w30 * (history[at + 242] as number) +
        w31 * (history[at + 253] as number) +
        w32 * (history[at + 256] as number) +
        w33 * (history[at + 267] as number) +
        w34 * (history[at + 278] as number) +
        w35 * (history[at + 281] as number) +
        w36 * (history[at + 292] as number) +
        w37 * (history[at + 303] as number) +
        w38 * (history[at + 306] as number) +
        w39 * (history[at + 317] as number);
      const position = samples - delay;
      const slot = (offset & MASK) >> 1;
      if (powerAt[slot] !== position) {
        let sum = 0;
        for (let i = 0; i < PROBES; i++) {
          const s = history[(offset + (probes[i] as number)) & MASK] as number;
          sum += s * s;
        }
        powerAt[slot] = position;
        power[slot] = sum;
      }
      const energy = power[slot] as number;
      if (energy > minimumEnergy && corr * corr > best * energy) {
        best = (corr * corr) / energy;
        candidate = offset;
      }
    }
    return { candidate, best };
  }

  /**
   * A sparse correlation search estimates the delay. Confirm on the entire frame
   * before subtracting: a loud but unrelated near-end voice must pass through.
   */
  clean(input: Int16Array, count: number, now: number): Int16Array {
    const expected = this.expected;
    if (expected >= 0) this.expected += count;
    if (count !== FRAME_SAMPLES || this.length < count || now - this.lastSent > 800) return input;
    let energy = 0;
    for (let i = 0; i < PROBES; i++) {
      const s = input[this.probes[i] as number] as number;
      this.wanted[i] = s;
      energy += s * s;
    }
    const minimumEnergy = PROBES * 100 * 100;
    if (energy < minimumEnergy) return input;
    const probed = energy;
    energy = 0;
    for (let i = 0; i < count; i++) energy += (input[i] as number) * (input[i] as number);
    const { history } = this;
    const end = this.end;
    let best = energy * 0.32;
    let gain = 0;
    let match = 0;
    const confirm = (from: number, to: number) => {
      const last = Math.min(end - count, to);
      for (let offset = Math.max(end - this.length, from); offset <= last; offset++) {
        let power = 0;
        let corr = 0;
        const at = offset & MASK;
        for (let i = 0; i < count; i++) {
          const s = history[at + i] as number;
          corr += (input[i] as number) * s;
          power += s * s;
        }
        if (power > 0 && corr * corr > best * power) {
          best = (corr * corr) / power;
          match = offset;
          gain = Math.min(1.5, Math.max(-1.5, corr / power));
        }
      }
    };
    if (expected >= 0) {
      const offset = end - (this.samples - expected);
      confirm(offset - DRIFT, offset + DRIFT);
    }
    if (gain === 0) {
      if (this.rest > 0 && this.length > SHORT_HISTORY) {
        this.rest--;
        return input;
      }
      const found = this.search(count, minimumEnergy);
      if (found.best >= probed * 0.28) confirm(found.candidate - 1, found.candidate + 1);
      this.rest = gain === 0 ? SEARCH_REST : 0;
    }
    if (gain === 0) return input;
    const matchStart = this.samples - (end - match);
    this.expected = matchStart + count;
    // A short, correlated voice can bias the whole-frame fit. Keep the measured
    // path only if an audible half still matches it; a uniform gain step must pass.
    if (
      this.gainStart >= this.samples - this.length &&
      Math.abs(gain - this.establishedGain) > Math.abs(this.establishedGain) * 0.1 &&
      this.supportsGain(input, match, this.establishedGain)
    ) {
      gain = this.establishedGain;
      // The matching half is fresh evidence even when the original frame rolls out.
      this.gainStart = Math.max(this.gainStart, matchStart);
    } else if (best >= energy * 0.9) {
      this.establishedGain = gain;
      this.gainStart = matchStart;
    }
    for (let i = 0; i < count; i++) {
      const echo = gain * (history[(match + i) & MASK] as number);
      // Int16Array truncates toward zero.
      this.frame[i] = Math.min(32767, Math.max(-32768, (input[i] as number) - echo));
    }
    return this.frame;
  }

  private supportsGain(input: Int16Array, match: number, gain: number): boolean {
    const half = FRAME_SAMPLES / 2;
    for (let start = 0; start < FRAME_SAMPLES; start += half) {
      let power = 0;
      let error = 0;
      for (let i = start; i < start + half; i++) {
        const echo = gain * (this.history[(match + i) & MASK] as number);
        const residual = (input[i] as number) - echo;
        power += echo * echo;
        error += residual * residual;
      }
      if (power > half * 100 * 100 && error <= power * 0.01) return true;
    }
    return false;
  }
}
