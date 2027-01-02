import { describe, expect, it } from "vitest";
import { FRAME_BYTES, FRAME_SAMPLES } from "./audio";
import { GlassesMic, MicWatch } from "./glasses-mic";

// Index zero and all-zero nibbles preserve the predictor, so the marker is the decoded sample.
function packet(seq: number, marker = 1): Uint8Array {
  const out = new Uint8Array(FRAME_BYTES);
  out[0] = seq;
  out[1] = seq >> 8;
  out[2] = marker;
  return out;
}

function listen() {
  const audio: number[] = [];
  return { audio, mic: new GlassesMic((pcm) => audio.push(pcm[0] as number)) };
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe("glasses microphone", () => {
  it("ignores idle links and detects audio-only stalls", () => {
    const mic = new MicWatch();
    expect(mic.stalled(10_000)).toBe(false);
    mic.enable(10_000);
    mic.frame(13_999);
    mic.enable(17_000);
    expect(mic.stalled(17_998)).toBe(false);
    expect(mic.stalled(17_999)).toBe(true);
    mic.disable();
    mic.frame(18_000);
    expect(mic.stalled(90_000)).toBe(false);
    mic.enable(90_000);
    expect(mic.stalled(90_000)).toBe(false);
    mic.enable(93_999);
    expect(mic.stalled(94_000)).toBe(true);
  });

  it("does not let unconfirmed zeros keep the microphone alive", () => {
    let now = 0;
    let count = 0;
    const watch = new MicWatch();
    const mic = new GlassesMic(
      (_, n) => {
        count += n;
      },
      () => watch.frame(now),
    );
    watch.enable(now);
    mic.receive(packet(3));
    for (let second = 1; second <= 4; second++) {
      now = second * 1_000;
      expect(mic.receive(packet(0))).toBe(true);
      now += 40;
      mic.releasePending();
    }
    expect(count).toBe(FRAME_SAMPLES);
    expect(watch.stalled(now)).toBe(true);
  });

  it("refreshes the watchdog when a held successor is delivered, not when it arrives", () => {
    let now = 0;
    const audio: number[] = [];
    const watch = new MicWatch();
    const mic = new GlassesMic(
      (pcm) => audio.push(pcm[0] as number),
      () => watch.frame(now),
    );
    watch.enable(now);
    mic.receive(packet(100, 1));
    now = 3_980;
    mic.receive(packet(102, 3));
    expect(watch.stalled(4_000)).toBe(true);
    now = 4_020;
    mic.releasePending();
    expect(audio).toEqual([1, 0, 3]);
    expect(watch.stalled(8_019)).toBe(false);
    expect(watch.stalled(8_020)).toBe(true);
  });

  it("does not let malformed frames change codec state or hide a real gap", () => {
    const { audio, mic } = listen();
    mic.receive(packet(50, 1));
    const bad = packet(51, 2);
    for (const n of [0, 4, 5, 6, 164, 166, 512]) {
      const copy = new Uint8Array(n);
      copy.set(bad.subarray(0, Math.min(n, bad.length)));
      expect(mic.receive(copy)).toBe(false);
    }
    for (const index of [89, 255]) {
      bad[4] = index;
      expect(mic.receive(bad)).toBe(false);
    }
    expect(mic.malformed).toBe(9);
    mic.receive(packet(52, 3));
    expect(mic.waiting).toBe(true);
    mic.releasePending();
    expect(mic.receive(packet(51, 2))).toBe(false);
    expect(audio).toEqual([1, 0, 3]);
    expect([mic.packets, mic.lost]).toEqual([2, 1]);
  });

  it("does not count adjacent reordering after a real loss as another loss", () => {
    const { audio, mic } = listen();
    for (const seq of [10, 12, 14, 13]) mic.receive(packet(seq, seq));
    expect(audio).toEqual([10, 0, 12, 13, 14]);
    expect(mic.lost).toBe(1);
    expect(mic.waiting).toBe(false);
  });

  it.each([249, 250, 251])("measures a discontinuity of %i from the held successor", (gap) => {
    const { audio, mic } = listen();
    mic.receive(packet(1000, 1));
    mic.receive(packet(1002, 2));
    mic.receive(packet(1003 + gap, 3));
    if (gap <= 250) {
      expect(audio).toEqual([1, 0, 2, 3]);
      expect(mic.lost).toBe(1 + gap);
    } else {
      expect(audio).toEqual([1, 3]);
      expect(mic.lost).toBe(0);
    }
    expect(mic.waiting).toBe(false);
  });

  it("starts a reordered reboot with zero even when one arrives first", () => {
    const { audio, mic } = listen();
    for (const seq of [100, 1, 0, 2, 3]) mic.receive(packet(seq, seq + 1));
    expect(audio).toEqual([101, 1, 2, 3, 4]);
    expect(mic.lost).toBe(0);
    expect(mic.waiting).toBe(false);
  });

  it.each([
    [0, 1],
    [1, 0],
    [0, 2],
  ])("rejects the late opening pair %i, %i after a wrap", (first, second) => {
    const { audio, mic } = listen();
    for (const seq of [65535, 0, 1, 2, 3, first, second]) mic.receive(packet(seq, seq + 2));
    expect(audio).toEqual([1, 2, 3, 4, 5]);
    mic.receive(packet(4, 6));
    mic.releasePending();
    expect(audio).toEqual(range(1, 6));
    expect([mic.packets, mic.lost, mic.waiting]).toEqual([6, 0, false]);
  });

  it("does not replay audio for a late zero or disturb adjacent reordering", () => {
    const { audio, mic } = listen();
    for (const seq of [0, 1, 2, 3, 0, 4, 6, 0, 5, 0, 8, 7]) mic.receive(packet(seq, seq + 1));
    expect(audio).toEqual(range(1, 9));
    expect([mic.packets, mic.lost, mic.waiting]).toEqual([9, 0, false]);
  });

  it("expires an unconfirmed zero without hiding a real gap", () => {
    const { audio, mic } = listen();
    mic.receive(packet(3, 3));
    mic.receive(packet(5, 5));
    mic.receive(packet(0, 9));
    expect(mic.receive(packet(0, 9))).toBe(false);
    mic.releasePending();
    mic.receive(packet(1, 10));
    mic.releasePending(); // The expired zero cannot combine with a later one.
    expect(audio).toEqual([3, 0, 5]);
    expect([mic.lost, mic.waiting]).toEqual([1, false]);
  });

  it("confirms an early reboot from a reordered first pair and drops the old successor", () => {
    const { audio, mic } = listen();
    mic.receive(packet(3, 3));
    mic.receive(packet(5, 5));
    mic.receive(packet(0, 10));
    mic.receive(packet(2, 12));
    expect(audio).toEqual([3]);
    expect(mic.receive(packet(2, 12))).toBe(false);
    mic.receive(packet(1, 11));
    expect(audio).toEqual([3, 10, 11, 12]);
    expect([mic.lost, mic.waiting]).toEqual([0, false]);
  });

  it("does not fabricate minutes of loss or silence at a discontinuity", () => {
    let count = 0;
    const mic = new GlassesMic((_, n) => {
      count += n;
    });
    mic.receive(packet(29200));
    mic.receive(packet(0));
    mic.receive(packet(25000));
    mic.receive(packet(25021));
    expect(mic.lost).toBe(20);
    expect(count).toBe(4 * FRAME_SAMPLES);
    mic.receive(packet(25023));
    mic.restart();
    mic.releasePending();
    mic.receive(packet(60000));
    expect([mic.packets, mic.lost]).toEqual([5, 20]);
  });
});
