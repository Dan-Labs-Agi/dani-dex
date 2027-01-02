/** IMA ADPCM, WAV and resampling for the glasses audio. See modules/glasses/BLE-PROTOCOL.md. */

export const RATE = 16_000;
/** 20 ms, mono 16 kHz. */
export const FRAME_SAMPLES = 320;
/** seq, predictor, step index. */
export const HEADER_BYTES = 5;
export const FRAME_BYTES = HEADER_BYTES + FRAME_SAMPLES / 2;

const INDEX = [-1, -1, -1, -1, 2, 4, 6, 8, -1, -1, -1, -1, 2, 4, 6, 8];
const STEP = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118,
  130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060,
  1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484,
  7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
];

const clamp = (value: number, low: number, high: number) => (value < low ? low : value > high ? high : value);

/** Identical to the glasses firmware: the first sample is in the HIGH nibble. */
export class Adpcm {
  pred = 0;
  index = 0;

  encode(pcm: Int16Array, from: number, count: number): Uint8Array {
    const out = new Uint8Array((count + 1) >> 1);
    for (let i = 0; i < count; i++) {
      let step = STEP[this.index] as number;
      let diff = (pcm[from + i] as number) - this.pred;
      let code = 0;
      if (diff < 0) {
        code = 8;
        diff = -diff;
      }
      let delta = step >> 3;
      if (diff >= step) {
        code |= 4;
        diff -= step;
        delta += step;
      }
      step >>= 1;
      if (diff >= step) {
        code |= 2;
        diff -= step;
        delta += step;
      }
      step >>= 1;
      if (diff >= step) {
        code |= 1;
        delta += step;
      }
      this.pred = clamp(code & 8 ? this.pred - delta : this.pred + delta, -32768, 32767);
      this.index = clamp(this.index + (INDEX[code] as number), 0, 88);
      if (i % 2 === 0) out[i >> 1] = code << 4;
      else out[i >> 1] = (out[i >> 1] as number) | code;
    }
    return out;
  }

  decode(data: Uint8Array, from: number, out: Int16Array): number {
    let n = 0;
    for (let b = from; b < data.length; b++) {
      const byte = data[b] as number;
      for (let half = 0; half < 2; half++) {
        const code = half === 0 ? byte >> 4 : byte & 0x0f;
        const step = STEP[this.index] as number;
        let delta = step >> 3;
        if (code & 4) delta += step;
        if (code & 2) delta += step >> 1;
        if (code & 1) delta += step >> 2;
        this.pred = clamp(code & 8 ? this.pred - delta : this.pred + delta, -32768, 32767);
        this.index = clamp(this.index + (INDEX[code] as number), 0, 88);
        out[n++] = this.pred;
      }
    }
    return n;
  }

  /** Decodes a whole packet, whose header carries the codec state. The caller has checked its length. */
  decodePacket(packet: Uint8Array, out: Int16Array): number {
    this.pred = (((packet[2] as number) | ((packet[3] as number) << 8)) << 16) >> 16;
    this.index = Math.min(packet[4] as number, 88);
    return this.decode(packet, HEADER_BYTES, out);
  }
}

export function resample(input: Int16Array, from: number, to: number): Int16Array {
  if (from === to || input.length === 0) return input;
  const out = new Int16Array(Math.floor((input.length * to) / from));
  const step = from / to;
  for (let i = 0; i < out.length; i++) {
    const at = i * step;
    const j = Math.min(Math.floor(at), input.length - 1);
    const k = Math.min(j + 1, input.length - 1);
    const f = at - j;
    // Int16Array truncates toward zero.
    out[i] = (input[j] as number) * (1 - f) + (input[k] as number) * f;
  }
  return out;
}

const ascii = (bytes: Uint8Array, at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));

/**
 * Reads a 16-bit PCM WAV as 16 kHz mono. A streamed WAV may carry an unknown data length, so the
 * rest of the file is used then.
 */
export function readWav16k(bytes: Uint8Array): Int16Array {
  if (bytes.length < 12 || ascii(bytes, 0) !== "RIFF" || ascii(bytes, 8) !== "WAVE") throw new Error("Not a WAV");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 12;
  let rate = 0;
  let channels = 0;
  let bits = 0;
  while (pos + 8 <= bytes.length) {
    const id = ascii(bytes, pos);
    const size = view.getInt32(pos + 4, true);
    const body = pos + 8;
    if (id === "fmt ") {
      channels = view.getInt16(body + 2, true);
      rate = view.getInt32(body + 4, true);
      bits = view.getInt16(body + 14, true);
    } else if (id === "data") {
      if (bits !== 16 || channels < 1 || channels > 2 || rate <= 0) throw new Error("Unsupported WAV");
      const length = size < 0 || size > bytes.length - body ? bytes.length - body : size;
      const mono = new Int16Array(Math.floor(length / (2 * channels)));
      for (let i = 0; i < mono.length; i++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) sum += view.getInt16(body + (i * channels + c) * 2, true);
        mono[i] = sum / channels;
      }
      return resample(mono, rate, RATE);
    }
    if (size < 0) break;
    pos = body + size + (size & 1);
  }
  throw new Error("No audio data");
}

/** 16 kHz mono samples as a WAV file. */
export function writeWav16k(pcm: Int16Array): Uint8Array {
  const data = pcm.length * 2;
  const out = new Uint8Array(44 + data);
  const view = new DataView(out.buffer);
  const tag = (at: number, text: string) => {
    for (let i = 0; i < 4; i++) out[at + i] = text.charCodeAt(i);
  };
  tag(0, "RIFF");
  view.setInt32(4, 36 + data, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  view.setInt32(16, 16, true);
  view.setInt16(20, 1, true);
  view.setInt16(22, 1, true);
  view.setInt32(24, RATE, true);
  view.setInt32(28, RATE * 2, true);
  view.setInt16(32, 2, true);
  view.setInt16(34, 16, true);
  tag(36, "data");
  view.setInt32(40, data, true);
  for (let i = 0; i < pcm.length; i++) view.setInt16(44 + i * 2, pcm[i] as number, true);
  return out;
}

/** The two rising notes before a spoken timer or reminder. */
export function chime(): Int16Array {
  const out: number[] = [];
  for (const [freq, secs] of [
    [880, 0.18],
    [1320, 0.32],
  ] as const) {
    const n = Math.floor(RATE * secs);
    for (let i = 0; i < n; i++) {
      const env = Math.min(1, i / 160) * Math.min(1, (n - i) / 1600);
      out.push(Math.trunc(9000 * env * Math.sin((2 * Math.PI * freq * i) / RATE)));
    }
  }
  return Int16Array.from(out);
}

/**
 * Streaming 24 kHz -> 16 kHz converter for AI voices (Gemini Live outputs 24 kHz).
 * Upsample x2, low-pass at 7.2 kHz (windowed sinc), keep every 3rd sample.
 * Filtering first stops the 8-12 kHz part of the voice folding back as harshness.
 */
export class Resampler24to16 {
  private readonly taps = new Float32Array(63);
  private readonly hist = new Float32Array(512);
  private inCount = 0;
  private outCount = 0;

  constructor() {
    const length = this.taps.length;
    const fc = 7200 / 48000;
    const mid = (length - 1) / 2;
    for (let k = 0; k < length; k++) {
      const n = k - mid;
      const sinc = n === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * n) / (Math.PI * n);
      const window = 0.54 - 0.46 * Math.cos((2 * Math.PI * k) / (length - 1));
      this.taps[k] = sinc * window * 2; // x2: makes up for the inserted zeros
    }
  }

  reset(): void {
    this.inCount = 0;
    this.outCount = 0;
    this.hist.fill(0);
  }

  process(input: Int16Array): Int16Array {
    const out = new Int16Array(Math.floor((input.length * 2) / 3) + 2);
    const { taps, hist } = this;
    let o = 0;
    for (let s = 0; s < input.length; s++) {
      hist[this.inCount & 511] = input[s] as number;
      this.inCount++;
      // Output m sits at upsampled index 3m and needs input up to floor(3m/2).
      while (3 * this.outCount <= 2 * (this.inCount - 1)) {
        const idx = 3 * this.outCount;
        let acc = 0;
        // Only even upsampled indices hold samples.
        for (let k = idx % 2; k < taps.length; k += 2) {
          const u = idx - k;
          if (u < 0) break;
          const xi = u / 2;
          if (this.inCount - xi <= 512) acc += (taps[k] as number) * (hist[xi & 511] as number);
        }
        out[o++] = clamp(Math.trunc(acc), -32768, 32767);
        this.outCount++;
      }
    }
    return out.slice(0, o);
  }
}
