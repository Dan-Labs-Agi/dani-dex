import { describe, expect, it } from "vitest";
import { Adpcm, Resampler24to16, readWav16k, writeWav16k } from "./audio";
import { samples } from "./test-support";

const sine = (freq: number, rate: number, n: number, amp = 10_000) =>
  samples(n, (i) => Math.trunc(amp * Math.sin((2 * Math.PI * freq * i) / rate)));

function rms(x: Int16Array, skip = 200): number {
  let sum = 0;
  for (let i = skip; i < x.length; i++) sum += (x[i] as number) ** 2;
  return Math.sqrt(sum / (x.length - skip));
}

describe("glasses audio", () => {
  it("keeps an ADPCM round trip close", () => {
    const pcm = sine(440, 16_000, 3200);
    const bytes = new Adpcm().encode(pcm, 0, pcm.length);
    expect(bytes.length).toBe(1600);
    const out = new Int16Array(pcm.length);
    const n = new Adpcm().decode(bytes, 0, out);
    expect(n).toBe(pcm.length);
    let error = 0;
    for (let i = 200; i < n; i++) error += ((out[i] as number) - (pcm[i] as number)) ** 2;
    expect(10 * Math.log10(rms(pcm) ** 2 / (error / (n - 200)))).toBeGreaterThan(20);
  });

  it("matches the firmware's nibble order", () => {
    const bytes = new Adpcm().encode(Int16Array.of(0, 1000, -1000, 32767), 0, 4);
    expect([...bytes]).toEqual([0x07, 0xf7]);
  });

  it("keeps voice and cuts high tones while resampling", () => {
    const resampler = new Resampler24to16();
    const low = resampler.process(sine(1000, 24_000, 24_000));
    expect(Math.abs(low.length - 16_000)).toBeLessThanOrEqual(2);
    const lowRatio = rms(low) / (10_000 / Math.SQRT2);
    resampler.reset();
    // Would fold to 6 kHz without filtering.
    const high = resampler.process(sine(10_000, 24_000, 24_000));
    expect(lowRatio).toBeGreaterThan(0.9);
    expect(lowRatio).toBeLessThan(1.1);
    expect(rms(high) / (10_000 / Math.SQRT2)).toBeLessThan(0.05);
  });

  it("resamples the same in small chunks", () => {
    const whole = sine(1000, 24_000, 4800);
    const once = new Resampler24to16().process(whole);
    const resampler = new Resampler24to16();
    const parts: number[] = [];
    for (let i = 0; i < whole.length; i += 337) parts.push(...resampler.process(whole.subarray(i, i + 337)));
    expect(parts).toEqual([...once]);
  });

  it("reads back a WAV it wrote", () => {
    const pcm = Int16Array.of(0, 1, -1, 32767, -32768);
    expect([...readWav16k(writeWav16k(pcm))]).toEqual([...pcm]);
    expect(() => readWav16k(new Uint8Array(4))).toThrow("Not a WAV");
  });
});
