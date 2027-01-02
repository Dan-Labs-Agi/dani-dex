import { describe, expect, it } from "vitest";
import { Adpcm, FRAME_BYTES, FRAME_SAMPLES } from "./audio";
import { PlaybackReference } from "./playback-reference";
import { encodePacket, random, samples } from "./test-support";

const silence = new Int16Array(FRAME_SAMPLES);

function playback(reference: PlaybackReference, seed: number, now: number): Int16Array {
  const next = random(seed);
  const pcm = samples(FRAME_SAMPLES, () => next(-6000, 6000));
  const packet = new Uint8Array(FRAME_BYTES);
  encodePacket(new Adpcm(), packet, seed, pcm);
  reference.remember(packet, now);
  new Adpcm().decodePacket(packet, pcm);
  return pcm;
}

const clean = (reference: PlaybackReference, mic: Int16Array, now: number) =>
  reference.clean(mic, mic.length, now).slice(0, mic.length);

const squaredError = (a: Int16Array, b: Int16Array) =>
  a.reduce((sum, value, i) => sum + (value - (b[i] as number)) ** 2, 0);

describe("speaker echo removal", () => {
  it("keeps cancelling through a blocked flush and retires only older playback on a late ack", () => {
    const reference = new PlaybackReference();
    const old = playback(reference, 1, 0);
    // The CTRL write waits behind an outstanding SPK, then waits for firmware confirmation.
    expect(clean(reference, old, 100)).toEqual(silence);
    reference.flushSent();
    expect(clean(reference, old, 120)).toEqual(silence);

    const next = playback(reference, 2, 140);
    reference.flushSent();
    const newest = playback(reference, 3, 160);
    reference.flushConfirmed();
    expect(clean(reference, old, 180)).toEqual(old);
    expect(clean(reference, next, 180)).toEqual(silence);
    reference.flushConfirmed();
    expect(clean(reference, next, 200)).toEqual(next);
    expect(clean(reference, newest, 200)).toEqual(silence);
  });

  it("preserves speech matching the echo on either half but tracks real gain changes", () => {
    const reference = new PlaybackReference();
    const echo = playback(reference, 4, 0);
    expect(clean(reference, echo, 20)).toEqual(silence);
    for (let half = 0; half < 2; half++) {
      const nearby = samples(echo.length, (i) =>
        Math.floor(i / (echo.length / 2)) === half ? (echo[i] as number) : 0,
      );
      const mic = samples(echo.length, (i) => (echo[i] as number) + (nearby[i] as number));
      expect(clean(reference, mic, 40 + half * 20)).toEqual(nearby);
    }
    expect(
      clean(
        reference,
        samples(echo.length, (i) => -(echo[i] as number)),
        80,
      ),
    ).toEqual(silence);
  });

  it("renews the echo gain from a matching half across a history wrap after a mic stall", () => {
    const reference = new PlaybackReference();
    const pending: Int16Array[] = [];
    // SPK stays 320 ms ahead. MIC stalls for 680 ms, then speech overlaps the last frame before
    // the original gain reference rolls out and the next one.
    for (let seq = 0; seq <= 51; seq++) {
      const now = seq * 20;
      pending.push(playback(reference, seq, now));
      if (now < 320) continue;
      const echo = pending.shift() as Int16Array;
      if (now === 320) expect(clean(reference, echo, now)).toEqual(silence);
      if (now === 1000 || now === 1020) {
        const nearby = samples(echo.length, (i) => (i < echo.length / 2 ? (echo[i] as number) : 0));
        const mic = samples(echo.length, (i) => (echo[i] as number) + (nearby[i] as number));
        expect(clean(reference, mic, now)).toEqual(nearby);
      }
    }
  });

  it("reduces a phase-locked echo without removing a concurrent voice", () => {
    const reference = new PlaybackReference();
    const tone = samples(FRAME_SAMPLES, (i) => Math.trunc(10_000 * Math.sin((Math.PI * i) / 4)));
    const packet = new Uint8Array(FRAME_BYTES);
    encodePacket(new Adpcm(), packet, 0, tone);
    reference.remember(packet, 0);
    const played = new Int16Array(FRAME_SAMPLES);
    new Adpcm().decodePacket(packet, played);

    // Preserve the 2 kHz zero crossings despite ADPCM quantization noise.
    const nearby = samples(FRAME_SAMPLES, (i) => Math.trunc(2500 * Math.sin((Math.PI * i) / 8)));
    const mic = samples(FRAME_SAMPLES, (i) => (nearby[i] as number) + (i % 4 === 0 ? 0 : (played[i] as number) / 2));
    const result = clean(reference, mic, 20);
    expect(squaredError(result, nearby)).toBeLessThan(squaredError(mic, nearby) * 0.05);
    expect(clean(reference, nearby, 20)).toEqual(nearby);
  });

  it("reduces a delayed echo while concurrent speech survives", () => {
    const reference = new PlaybackReference();
    const next = random(73);
    const encoder = new Adpcm();
    const decoder = new Adpcm();
    const recorded = new Int16Array(FRAME_SAMPLES);
    for (let seq = 0; seq < 70; seq++) {
      const packet = new Uint8Array(FRAME_BYTES);
      encodePacket(
        encoder,
        packet,
        seq,
        samples(FRAME_SAMPLES, () => next(-10_000, 10_000)),
      );
      reference.remember(packet, seq * 20);
      if (seq === 58) decoder.decodePacket(packet, recorded);
    }
    const nearby = samples(320, () => next(-1800, 1800));
    const both = samples(320, (i) => (nearby[i] as number) + Math.trunc((recorded[i] as number) / 2));
    const result = clean(reference, both, 1400);
    expect(squaredError(result, nearby)).toBeLessThan(squaredError(both, nearby) * 0.02);
    expect(clean(reference, nearby, 1400)).toEqual(nearby);
    expect(clean(reference, both, 3000)).toEqual(both);
    reference.clear();
    expect(clean(reference, both, 1410)).toEqual(both);
  });

  it("follows an echo at an odd delay through speech, a pause and its return", () => {
    const reference = new PlaybackReference();
    const near = random(91);
    const voice = random(17);
    const encoder = new Adpcm();
    // Like speech, neighbouring samples are close. The search visits every second delay.
    let level = 0;
    const played: Int16Array[] = [];
    const delay = 37;
    let before = 0;
    let after = 0;
    for (let seq = 0; seq < 120; seq++) {
      const now = seq * 20;
      const packet = new Uint8Array(FRAME_BYTES);
      encodePacket(
        encoder,
        packet,
        seq,
        samples(FRAME_SAMPLES, () => {
          level = Math.trunc(level * 0.7) + voice(-5000, 5000);
          return level;
        }),
      );
      reference.remember(packet, now);
      const spoken = new Int16Array(FRAME_SAMPLES);
      new Adpcm().decodePacket(packet, spoken);
      played.push(spoken);
      if (seq < 60) continue;
      const source = played[seq - 30] as Int16Array;
      const earlier = played[seq - 31] as Int16Array;
      const audible = seq < 80 || seq >= 95;
      const nearby = samples(FRAME_SAMPLES, () => near(-900, 900));
      const mic = samples(FRAME_SAMPLES, (i) => {
        const echo = i >= delay ? source[i - delay] : earlier[FRAME_SAMPLES - delay + i];
        return (nearby[i] as number) + (audible ? Math.trunc((echo as number) / 2) : 0);
      });
      const result = clean(reference, mic, now);
      if (!audible) expect(result).toEqual(nearby);
      // The first frames after the echo returns may pass before the next full search.
      else if (seq < 80 || seq >= 100) {
        before += squaredError(mic, nearby);
        after += squaredError(result, nearby);
      }
    }
    expect(after).toBeLessThan(before * 0.05);
  });
});
