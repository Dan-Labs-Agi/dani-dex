import { describe, expect, it } from "vitest";
import { pcmFromBytes } from "./bytes";
import { filled, samples } from "./test-support";
import { VoiceFrames } from "./voice-frames";

const take = (frames: VoiceFrames, rate = 16_000) => pcmFromBytes(frames.take(rate));

function ready(): VoiceFrames {
  const frames = new VoiceFrames();
  frames.ready();
  return frames;
}

describe("speech kept while the voice connects", () => {
  it("survives burst sizes, buffer reuse and wrap", () => {
    const frames = ready();
    const source = new Int16Array(1_600);
    let sent = 0;
    let received = 0;
    for (let i = 0; i < 400; i++) {
      const size = [1600, 319, 1, 640, 320][i % 5] as number;
      for (let j = 0; j < size; j++) source[j] = sent++;
      expect(frames.append(source, size)).toBe(true);
      source.fill(0);
      while (frames.hasFrame) {
        const first = received;
        received += 320;
        expect(take(frames)).toEqual(samples(320, (j) => first + j));
      }
    }
    expect(received).toBe(sent);
  });

  it("keeps the actual onset through a slow setup and does not gate later quiet frames", () => {
    const frames = new VoiceFrames();
    // Only the first 320 samples are valid; the reused tail must not trigger capture.
    const quiet = samples(1600, (i) => (i < 320 ? 17 : 1200));
    for (let i = 0; i < 575; i++) expect(frames.append(quiet, 320)).toBe(true); // 11.5 seconds
    const retained = frames.size;
    expect(retained).toBeGreaterThanOrEqual(320);
    expect(retained).toBeLessThanOrEqual(3200);
    const burst = samples(1600, (i) => (i >= 511 && i <= 790 ? -1500 : 17));
    expect(frames.append(burst, burst.length)).toBe(true);
    for (let i = 0; i < 10; i++) expect(frames.append(quiet, 320)).toBe(true);
    frames.ready();
    const silence = filled(320, 17);
    for (let i = 0; i < Math.floor(retained / 320); i++) expect(take(frames)).toEqual(silence);
    for (let i = 1; i <= 4; i++) expect(take(frames)).toEqual(burst.slice(i * 320, (i + 1) * 320));
    for (let i = 0; i < 10; i++) expect(take(frames)).toEqual(silence);
    expect(frames.size).toBe(0);
  });

  it("keeps both words and the edges of a long pause on a cold start", () => {
    const frames = new VoiceFrames();
    const word = filled(320, -900);
    for (let i = 0; i < 10; i++) expect(frames.append(word, 320)).toBe(true);
    const room = samples(320, (i) => (i % 4 === 0 ? -240 : 120));
    const tail = filled(320, 34);
    const lead = filled(320, -48);
    expect(frames.append(tail, 320)).toBe(true);
    for (let i = 0; i < 448; i++) expect(frames.append(room, 320)).toBe(true);
    expect(frames.append(lead, 320)).toBe(true);
    // The second onset straddles ready(), in a partially filled frame.
    const next = filled(320, 1200);
    expect(frames.append(next, 127)).toBe(true);
    frames.ready();
    expect(frames.append(next, 193)).toBe(true);
    for (let i = 0; i < 10; i++) expect(take(frames)).toEqual(word);
    const pause = Math.floor(frames.size / 320) - 1;
    expect(pause).toBeGreaterThanOrEqual(30); // 600-1000 ms, not nine seconds
    expect(pause).toBeLessThanOrEqual(50);
    expect(take(frames)).toEqual(tail);
    for (let i = 0; i < pause - 2; i++) expect(take(frames)).toEqual(room);
    expect(take(frames)).toEqual(lead);
    expect(take(frames)).toEqual(next);
    expect(frames.size).toBe(0);
  });

  it("shortens startup room noise but keeps soft speech and live quiet", () => {
    const frames = new VoiceFrames();
    const room = filled(320, 140);
    const word = filled(320, 550);
    const soft = samples(320, (i) => i - 160);
    for (let i = 0; i < 450; i++) expect(frames.append(room, 320)).toBe(true);
    expect(frames.append(word, 320)).toBe(true);
    for (let i = 0; i < 50; i++) expect(frames.append(soft, 320)).toBe(true);
    expect(frames.append(word, 320)).toBe(true);
    frames.ready();
    const before = Math.floor(frames.size / 320) - 52;
    expect(before).toBeGreaterThanOrEqual(10);
    expect(before).toBeLessThanOrEqual(50);
    for (let i = 0; i < before; i++) expect(take(frames)).toEqual(room);
    expect(take(frames)).toEqual(word);
    for (let i = 0; i < 50; i++) expect(take(frames)).toEqual(soft);
    expect(take(frames)).toEqual(word);
    for (let i = 0; i < 100; i++) expect(frames.append(room, 320)).toBe(true);
    for (let i = 0; i < 100; i++) expect(take(frames)).toEqual(room);
    expect(frames.size).toBe(0);
  });

  it("fits continuous speech in the opening deadline and drains without overwriting", () => {
    const frames = new VoiceFrames();
    const input = new Int16Array(320);
    for (let i = 0; i < 600; i++) {
      input.fill(i + 200);
      expect(frames.append(input, 320)).toBe(true);
    }
    frames.ready();
    expect(frames.append(new Int16Array(16_000), 16_000)).toBe(false);
    expect(frames.append(filled(320, -800), 320)).toBe(true);
    for (let i = 0; i < 600; i++) expect(take(frames)).toEqual(filled(320, i + 200));
    expect(take(frames)).toEqual(filled(320, -800));
    frames.clear();
    input.fill(0);
    for (let i = 0; i < 300; i++) expect(frames.append(input, 320)).toBe(true);
    expect(frames.size).toBeLessThanOrEqual(3200);
  });

  it("interpolates for Realtime across packets but not across sessions", () => {
    const frames = new VoiceFrames();
    expect(
      frames.append(
        samples(320, (i) => i * 3),
        320,
      ),
    ).toBe(true);
    const first = take(frames, 24_000);
    expect(first.length).toBe(480);
    expect(first.at(-1)).toBe(956);
    expect(
      frames.append(
        samples(320, (i) => 960 + 3 * i),
        320,
      ),
    ).toBe(true);
    expect(take(frames, 24_000)).toEqual(samples(480, (i) => 958 + 2 * i));
    frames.clear();
    expect(frames.append(new Int16Array(320), 320)).toBe(true);
    expect(take(frames, 24_000)).toEqual(new Int16Array(480));
  });

  it("cannot overwrite unsent audio on a slow network or replay it after a wake", () => {
    const frames = ready();
    const input = filled(320, 17);
    for (let i = 0; i < 200; i++) expect(frames.append(input, input.length)).toBe(true);
    expect(frames.append(Int16Array.of(18), 1)).toBe(false);
    for (let i = 0; i < 200; i++) expect(take(frames)).toEqual(input);
    expect(frames.hasFrame).toBe(false);
    frames.append(input, 319);
    frames.clear();
    frames.append(input, 1);
    expect(frames.hasFrame).toBe(false);
  });
});
