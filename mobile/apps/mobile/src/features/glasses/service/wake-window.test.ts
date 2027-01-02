import { beforeEach, describe, expect, it } from "vitest";
import { filled, samples } from "./test-support";
import { WakeBatch, WakeWindow } from "./wake-window";

const frame = samples(320, (i) => i + 1);
const room = samples(2_560, (i) => (i % 2 === 0 ? 450 : -450));

let window: WakeWindow;
let batch: WakeBatch;

beforeEach(() => {
  window = new WakeWindow();
  batch = new WakeBatch();
});

async function start(now = 1_000, audio = room): Promise<number> {
  window.reset(true);
  window.accept(audio, audio.length, now);
  const session = await window.awaitAudio();
  expect(session).not.toBeNull();
  return session as number;
}

async function take(session: number): Promise<WakeBatch> {
  const next = await window.take(session, batch);
  expect(next).not.toBeNull();
  batch = next as WakeBatch;
  return batch;
}

const heard = () => batch.samples.slice(0, batch.count);

describe("wake window", () => {
  it.each(["hey dani", "hey danny"])("wakes once, and only on the exact final phrase %s", async (phrase) => {
    const session = await start();
    (await take(session)).clear();
    for (const miss of [
      "",
      "hey",
      "dani",
      "hey dan",
      "hi danny",
      "hey daniel",
      "hey daddy",
      "hey donny",
      "hey denny",
      "hey [unk]",
      "[unk] hey dani",
      "hey danny [unk]",
      "they dani",
      "okay hey dani",
      "hey dani please",
      "hey dani hey dani",
    ]) {
      expect(window.match(session, miss, 1, 1_000), miss).toBe(false);
    }
    expect(window.match(session, phrase, Number.NaN, 1_000)).toBe(false);
    expect(window.match(session, phrase, 0.749, 1_000)).toBe(false);
    expect(window.match(session, phrase, 0.75, 1_000)).toBe(true);
    expect(window.match(session, phrase, 1, 1_000)).toBe(false);
    window.accept(frame, frame.length, 1_020);
    expect(await window.take(session, batch)).toBeNull();
    expect(window.confirm(session, 1_040)).toBe(true);
    expect(window.confirm(session, 1_060)).toBe(false);
  });

  it("suppresses an exact final during continuous speech, even with quiet audio queued", async () => {
    // The whole batch is below 800 RMS, but the last 160 ms are still speech.
    const speech = samples(8_000, (i) => (i < 5_440 ? 300 : i % 2 === 0 ? 1_100 : -1_100));
    const session = await start(1_000, speech);
    (await take(session)).clear();
    window.accept(room, room.length, 1_160);
    expect(window.match(session, "hey dani", 1, 1_160)).toBe(false);

    (await take(session)).clear();
    window.accept(speech, speech.length, 1_660);
    expect(window.match(session, "hey dani", 1, 1_660)).toBe(true);
  });

  it("spans the quiet tail over eight reused frames and evicts earlier speech", async () => {
    const session = await start(1_000, filled(2_560, -32768));
    (await take(session)).clear();
    const reused = filled(640, 32767);
    for (let index = 0; index < 8; index++) {
      const now = 1_020 + index * 20;
      reused.set(room.subarray(0, 320));
      window.accept(reused, 320, now);
      reused.fill(32767);
      (await take(session)).clear();
      expect(window.match(session, "hey danny", 1, now)).toBe(index === 7);
    }
  });

  it("uses the exact energy for the quiet threshold and rolls it by one sample", async () => {
    const audio = filled(2_561, -800);
    audio[1] = 801;
    const session = await start(1_000, audio);
    (await take(session)).clear();
    expect(window.match(session, "hey dani", 1, 1_000)).toBe(false);
    window.accept(audio, 1, 1_001);
    (await take(session)).clear();
    expect(window.match(session, "hey dani", 1, 1_001)).toBe(true);
  });

  it("does not let a new decoder borrow quiet samples from the previous one", async () => {
    (await take(await start())).clear();
    const session = await start(1_020, frame);
    (await take(session)).clear();
    expect(window.match(session, "hey dani", 1, 1_020)).toBe(false);
    window.accept(room, room.length - frame.length, 1_160);
    (await take(session)).clear();
    expect(window.match(session, "hey dani", 1, 1_160)).toBe(true);
  });

  it("fences late results and posted callbacks after a reset", async () => {
    expect(window.match(0, "hey dani", 1, 40)).toBe(false);
    expect(window.confirm(0, 40)).toBe(false);
    const first = await start();
    (await take(first)).clear();
    window.reset(false);
    window.reset(false);
    window.accept(frame, frame.length, 1_020);
    expect(await window.take(first, batch)).toBeNull();
    const second = await start(1_040);
    expect((await take(second)).count).toBe(room.length);
    batch.clear();
    expect(window.match(first, "hey dani", 1, 1_040)).toBe(false);
    expect(window.match(second, "hey dani", 1, 1_040)).toBe(true);
    const third = await start(1_060);
    (await take(third)).clear();
    expect(window.match(third, "hey dani", 1, 1_060)).toBe(true);
    expect(window.confirm(second, 1_080)).toBe(false);
    window.close();
    window.reset(true);
    window.accept(frame, frame.length, 1_100);
    expect(window.match(third, "hey dani", 1, 1_120)).toBe(false);
    expect(window.confirm(third, 1_120)).toBe(false);
    expect(await window.awaitAudio()).toBeNull();
  });

  it("neither borrows freshness from a stale decode nor drops newer queued audio", async () => {
    const session = await start();
    const decoding = await take(session);
    window.accept(frame, frame.length, 1_400);
    decoding.clear();
    expect(window.match(session, "hey dani", 1, 1_510)).toBe(false);
    expect(window.confirm(session, 1_510)).toBe(false);

    expect((await take(session)).count).toBe(frame.length);
    expect(heard()).toEqual(frame);
    batch.clear();
    expect(window.match(session, "hey dani", 1, 1_520)).toBe(true);
    expect(window.confirm(session, 1_540)).toBe(true);
  });

  it("keeps the next utterance across an expired dispatch", async () => {
    const old = await start();
    (await take(old)).clear();
    const onset = filled(320, 2_000);
    window.accept(onset, onset.length, 1_480);
    expect(window.match(old, "hey dani", 1, 1_490)).toBe(true);
    window.accept(frame, frame.length, 1_500);
    expect(await window.take(old, batch)).toBeNull();
    expect(window.confirm(old, 1_501)).toBe(false);

    window.accept(frame, frame.length, 1_520);
    const next = (await window.awaitAudio()) as number;
    expect(next).not.toBe(old);
    await take(next);
    expect([...heard()]).toEqual([...onset, ...frame, ...frame]);
    batch.clear();
    expect(window.match(next, "hey dani", 1, 1_520)).toBe(false);
    for (let i = 0; i < 6; i++) window.accept(frame, frame.length, 1_540 + i * 20);
    (await take(next)).clear();
    expect(window.match(next, "hey dani", 1, 1_640)).toBe(true);
    expect(window.confirm(next, 1_640)).toBe(true);
  });

  it("dates a dispatch from the last audio in the decoded batch", async () => {
    const session = await start();
    window.accept(frame, frame.length, 1_200);
    (await take(session)).clear();
    expect(window.match(session, "hey danny", 1, 1_700)).toBe(true);
    expect(window.confirm(session, 1_700)).toBe(true);

    const delayed = await start(1_720);
    (await take(delayed)).clear();
    window.accept(frame, frame.length, 2_000);
    expect(window.match(delayed, "hey danny", 1, 2_220)).toBe(true);
    expect(window.confirm(delayed, 2_221)).toBe(false);

    window.accept(room, room.length, 2_240);
    const fresh = (await window.awaitAudio()) as number;
    expect(fresh).not.toBe(delayed);
    (await take(fresh)).clear();
    expect(window.match(fresh, "hey dani", 1, 2_240)).toBe(true);
    expect(window.confirm(delayed, 2_240)).toBe(false);
    expect(window.confirm(fresh, 2_240)).toBe(true);
  });

  it("consumes only the valid samples before the buffer is reused", async () => {
    const session = await start(1_000, frame);
    const burst = filled(960, 77);
    window.accept(burst, 640, 1_040);
    burst.fill(-1);
    await take(session);
    expect([...heard()]).toEqual([...frame, ...filled(640, 77)]);
    batch.clear();
    expect(batch.samples.every((s) => s === 0)).toBe(true);
  });

  it("cannot join different utterances across gaps and backpressure", async () => {
    const beforeGap = await start();
    (await take(beforeGap)).clear();
    window.accept(frame, frame.length, 1_600);
    expect(window.match(beforeGap, "hey danny", 1, 1_600)).toBe(false);
    const beforeOverrun = (await window.awaitAudio()) as number;
    (await take(beforeOverrun)).clear();
    for (let i = 0; i < 26; i++) window.accept(frame, frame.length, 1_620 + i * 20);
    expect(window.match(beforeOverrun, "hey danny", 1, 2_120)).toBe(false);
    const current = (await window.awaitAudio()) as number;
    await take(current);
    expect(heard()).toEqual(frame);
  });
});
