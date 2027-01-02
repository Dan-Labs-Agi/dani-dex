import { describe, expect, it } from "vitest";
import { Conversation, DUPLEX_TIMEOUT_MS, DuplexGate } from "./conversation";
import { filled, samples } from "./test-support";

const audible = filled(320, 1_000);
const INT_MAX = 2_147_483_647;

/** The check the service makes before it starts a conversation: a phone task holds the microphone. */
const beginIfAllowed = (state: Conversation, now: number, keyword: boolean, offline: boolean, busy: boolean) =>
  !offline && !busy && state.begin(now, keyword);

function live(readyAt = 100): Conversation {
  const state = new Conversation();
  state.connected();
  expect(state.begin(0, false)).toBe(true);
  expect(state.ready(readyAt)).toBe(true);
  return state;
}

describe("duplex gate", () => {
  it("drains the old off and waits for its matching on after a rapid restart", () => {
    const gate = new DuplexGate();
    expect(gate.gateOn(0, 0)).toBe(false); // Initial connection, no Talk yet.
    expect(gate.begin(1, 0)).toBe(true);
    expect(gate.audio(1)).toBe(true);
    expect(gate.end()).toBe(true); // End A, before its off reply.
    expect(gate.begin(2, 1)).toBe(false);
    expect(gate.audio(2)).toBe(false);
    expect(gate.gateOn(3, 2)).toBe(false); // Duplicate initial on.
    gate.gateOff();
    gate.gateOff();
    expect(gate.authorized(4)).toBe(false);
    expect(gate.audio(3)).toBe(false);

    expect(gate.gateOn(5, 3)).toBe(true); // Only now request B's off.
    expect(gate.gateOn(6, 3)).toBe(false);
    gate.gateOff();
    expect(gate.authorized(7)).toBe(false);
    expect(gate.audio(3)).toBe(false); // Not a new decoded packet.
    expect(gate.audio(4)).toBe(true);
    expect(gate.authorized(8)).toBe(true);
    expect(gate.end()).toBe(true);
    expect(gate.authorized(9)).toBe(false);
  });

  it("cannot skip the barrier through a delayed initial on and repeated cancellation", () => {
    const gate = new DuplexGate();
    expect(gate.begin(0, 0)).toBe(false);
    expect(gate.audio(1)).toBe(false);
    gate.gateOff();
    expect(gate.end()).toBe(false); // Don't enqueue another on behind the initial one.
    expect(gate.begin(1, 1)).toBe(false);
    expect(gate.gateOn(2, 1)).toBe(true);
    expect(gate.end()).toBe(true);
    for (let i = 0; i < 3; i++) {
      expect(gate.begin(3, 1)).toBe(false);
      expect(gate.end()).toBe(false);
    }
    gate.gateOff();
    expect(gate.gateOn(4, 1)).toBe(false);
    expect(gate.begin(5, 1)).toBe(true);
    expect(gate.audio(2)).toBe(true);
    expect(gate.authorized(6)).toBe(false);
    gate.gateOff();
    expect(gate.authorized(7)).toBe(true);
  });

  it("fails closed on missing replies, even if the timer is late, and reconnecting clears it", () => {
    const gate = new DuplexGate();
    expect(gate.begin(0, 0)).toBe(false);
    expect(gate.gateOn(DUPLEX_TIMEOUT_MS, 0)).toBe(false);
    expect(gate.end()).toBe(false);
    expect(gate.begin(4_000, 0)).toBe(true);
    expect(gate.audio(1)).toBe(true);
    expect(gate.authorized(4_000 + DUPLEX_TIMEOUT_MS)).toBe(false);
    gate.gateOff(); // Arrives before the delayed timeout callback, but too late to open.
    expect(gate.authorized(4_000 + DUPLEX_TIMEOUT_MS)).toBe(false);
    expect(gate.end()).toBe(true);
    expect(gate.begin(8_000, 1)).toBe(false);
    expect(gate.audio(2)).toBe(false);
    expect(gate.authorized(8_000 + DUPLEX_TIMEOUT_MS)).toBe(false);
    gate.reset();
    expect(gate.gateOn(12_000, 0)).toBe(false);
    expect(gate.begin(12_001, 0)).toBe(true);
    expect(gate.end()).toBe(true); // Disconnect while an old off is still outstanding.
    gate.reset();
    expect(gate.begin(12_002, 0)).toBe(false);
    expect(gate.gateOn(12_003, 0)).toBe(true);
    gate.gateOff();
    expect(gate.audio(1)).toBe(true);
    expect(gate.authorized(12_004)).toBe(true);
  });
});

describe("conversation", () => {
  it("keeps wake and hardware talk local until the phone is online and free", () => {
    const state = new Conversation();
    state.connected();
    state.enableWake(true);

    const blocked = (now: number, offline: boolean, busy: boolean) => {
      expect(beginIfAllowed(state, now, true, offline, busy)).toBe(false);
      expect(state.standby).toBe(true);
      state.buttonDown(now + 10);
      expect(state.buttonUp(now + 110)).toBe("talk");
      expect(beginIfAllowed(state, now + 110, false, offline, busy)).toBe(false);
      expect(state.ready(now + 120)).toBe(false);
      expect(state.standby).toBe(true);
    };
    blocked(0, true, false);
    blocked(200, true, true);
    // Returning online must not bypass an open task, recording, vault or consent prompt.
    blocked(400, false, true);

    expect(beginIfAllowed(state, 600, true, false, false)).toBe(true);
    expect(state.ready(700)).toBe(true);
    state.sleep();
    state.buttonDown(800);
    expect(state.buttonUp(900)).toBe("talk");
    expect(beginIfAllowed(state, 900, false, false, false)).toBe(true);
    expect(state.ready(1_000)).toBe(true);
  });

  it("buffers only post-wake audio on a normal wake and needs both confirmations", () => {
    const state = new Conversation();
    const gate = new DuplexGate();
    state.connected();
    state.enableWake(true);
    expect(gate.gateOn(0, 0)).toBe(false);
    expect(gate.audio(20)).toBe(false);
    expect(state.begin(100, true)).toBe(true);
    expect(gate.begin(100, 20)).toBe(true);
    expect(gate.audio(21)).toBe(true);
    expect(gate.authorized(101)).toBe(false);
    gate.gateOff();
    expect(gate.authorized(102)).toBe(true);
    expect(state.ready(200)).toBe(true);
    state.sleep();
    expect(gate.end()).toBe(true);
    expect(state.standby).toBe(true);
    expect(gate.gateOn(201, 21)).toBe(false);
    expect(gate.audio(22)).toBe(false);
  });

  it("survives ten thousand wake, sleep and reconnect cycles", () => {
    const state = new Conversation();
    const failures: string[] = [];
    for (let i = 0; i < 10_000; i++) {
      // Collected, then compared once: one assertion per step would take minutes.
      const check = (what: string, value: unknown, wanted: unknown) => {
        if (value !== wanted) failures.push(`cycle ${i}: ${what} was ${String(value)}`);
      };
      const start = i * 100_000;
      check("begin offline keyword", state.begin(start, true), false);
      check("begin offline", state.begin(start, false), false);
      state.enableWake(true);
      check("handsFree offline", state.handsFree, false);
      state.connected();
      check("active idle", state.active, false);
      check("keyword without wake", state.begin(start, true), false);
      state.enableWake(true);
      check("standby", state.standby, true);
      check("begin", state.begin(start, true), true);
      check("begin twice", state.begin(start, false), false);
      const ready = start + (i % 1_023);
      check("ready", state.ready(ready), true);
      check("standby while live", state.standby, false);
      check("remaining", state.remaining(ready + 29_999), 1);
      state.speech(ready + 29_999, true);
      check("remaining speaking", state.remaining(ready + 29_999), 30_000);
      state.speech(ready + 30_000, false);
      // An assistant reply still playing on the glasses isn't silence.
      state.playback(ready + 31_000, audible, 400, 0);
      check("remaining playing", state.remaining(ready + 61_399), 1);
      check("remaining done", state.remaining(ready + 61_400), 0);
      state.buttonDown(ready + 61_400);
      state.sleep();
      check("standby after sleep", state.standby, true);
      check("stale press", state.buttonUp(ready + 61_401), null);
      check("late ready", state.ready(ready + 61_401), false);
      check("wake again", state.begin(ready + 61_420, true), true);
      if (i % 2 === 0) {
        check("ready again", state.ready(ready + 61_500), true);
        state.speech(ready + 61_501, true);
      }
      state.buttonDown(ready + 61_505);
      state.disconnected(false);
      check("active after drop", state.active, false);
      check("ready after drop", state.ready(ready + 61_510), false);
      state.buttonDown(ready + 61_511);
      state.connected();
      check("press across reconnect", state.buttonUp(ready + 61_512), null);
      check("standby again", state.standby, true);
      check("inactive", state.active, false);
      state.disconnected(true);
    }
    expect(failures).toEqual([]);
  });

  it("holds the timer until realtime speech stops", () => {
    const state = new Conversation();
    state.connected();
    state.enableWake(true);
    expect(state.begin(0, true)).toBe(true);
    expect(state.ready(100)).toBe(true);
    state.speech(1_000, true);
    state.playback(2_000, audible, 400, 0);
    expect(state.speaking).toBe(true);
    expect(state.remaining(41_000)).toBe(30_000);
    state.speech(41_000, false);
    expect(state.speaking).toBe(false);
    expect(state.remaining(70_999)).toBe(1);
    expect(state.remaining(71_000)).toBe(0);
    state.sleep();
    expect(state.standby).toBe(true);
  });

  it("does not let queued callbacks revive silence before the timeout runs", () => {
    const state = live();
    state.playback(1_000, audible, 500, 0);
    const expiry = 31_500;
    expect(state.remaining(expiry - 1)).toBe(1);

    // A late VAD start would cancel the pending timeout and wait for a stop edge.
    state.speech(expiry, true);
    expect(state.speaking).toBe(false);
    state.playbackProgress(expiry + 1, 0, 250);
    expect(state.remaining(expiry + 1)).toBe(0);
    expect(state.playback(expiry + 2, audible, 500, 0)).toBe(0);
    state.interrupted(expiry + 3);
    expect(state.remaining(expiry + 3)).toBe(0);
  });

  it("starts silence at the actual playout even when Bluetooth falls behind", () => {
    const state = live();
    expect(state.playback(1_000, audible, 12_000, 800)).toBe(12_800);
    expect(state.remaining(13_800)).toBe(30_000);
    // After 12.8 seconds the glasses still have seven seconds left, not zero.
    state.playbackProgress(13_800, 5_000, 2_000);
    expect(state.remaining(13_800)).toBe(37_000);
    state.playbackProgress(21_000, 0, 900);
    expect(state.remaining(21_000)).toBe(30_900);
    // The last positive reading projects a finish at 21.9 s, not the next poll.
    state.playbackProgress(22_500, 0, 0);
    expect(state.remaining(51_899)).toBe(1);
    expect(state.remaining(51_900)).toBe(0);
  });

  it("does not let late silence move the end of an already drained frame", () => {
    const state = live(0);
    state.playback(0, filled(1_600, 1_000), 100, 0);
    state.playback(5_000, new Int16Array(1_600), 100, 0);
    expect(state.remaining(30_099)).toBe(1);
    expect(state.remaining(30_100)).toBe(0);
  });

  it("starts silence after the last audible sample within one chunk", () => {
    const state = live(0);
    state.playback(
      1_000,
      samples(32_000, (i) => (i < 16_000 ? 1_000 : 0)),
      2_000,
      0,
    );
    expect(state.remaining(31_999)).toBe(1);
    expect(state.remaining(32_000)).toBe(0);
  });

  it("does not let silence and repeated telemetry keep an old reply alive", () => {
    const state = live();
    const silent = new Int16Array(16_000);
    state.playback(1_000, audible, 1_500, 500);
    for (let i = 0; i < 35; i++) {
      const now = 2_000 + i * 1_000;
      // New silent audio maintains two seconds of queue after the audible tail drains.
      state.playback(now, silent, 1_500, 500);
      state.playbackProgress(now, 1_500, 500);
    }
    expect(state.remaining(36_000)).toBe(0);
    state.sleep();
    expect(state.begin(37_000, false)).toBe(true);
    expect(state.ready(37_100)).toBe(true);
    expect(state.playback(38_000, audible, INT_MAX, INT_MAX)).toBe(38_000);
    state.playbackProgress(75_000, INT_MAX, INT_MAX);
    expect(state.remaining(105_999)).toBe(1);
    expect(state.remaining(106_000)).toBe(0);
  });

  it("gives a press only to the conversation in which it started", () => {
    const state = new Conversation();
    state.connected();
    state.buttonDown(0);
    expect(state.buttonUp(100)).toBe("talk");
    expect(state.buttonUp(101)).toBeNull();
    expect(state.begin(100, false)).toBe(true);
    state.buttonDown(200);
    expect(state.ready(300)).toBe(true);
    state.playback(350, audible, 12_000, 4_000);
    expect(state.buttonUp(400)).toBe("interrupt");
    state.interrupted(400);
    state.playbackProgress(450, 0, 3_000);
    expect(state.remaining(450)).toBe(29_950);
    state.buttonDown(500);
    expect(state.buttonUp(2_000)).toBe("end");
    state.buttonDown(2_100);
    state.sleep(); // End in the app, before the physical release.
    expect(state.buttonUp(2_200)).toBeNull();
    state.buttonDown(2_300);
    expect(state.begin(2_400, false)).toBe(true);
    expect(state.buttonUp(2_500)).toBeNull();
    state.buttonDown(2_600);
    state.sleep();
    expect(state.buttonUp(2_700)).toBeNull();
  });

  it("runs a manual conversation without wake but cannot rearm it", () => {
    const state = new Conversation();
    state.connected();
    expect(state.begin(0, false)).toBe(true);
    expect(state.remaining(0)).toBe(12_000);
    expect(state.ready(12_000)).toBe(false);
    state.sleep();
    expect(state.standby).toBe(false);
    expect(state.begin(15_000, false)).toBe(true);
    expect(state.ready(16_000)).toBe(true);
    state.enableWake(true);
    expect(state.active).toBe(true);
    state.speech(16_050, true);
    state.buttonDown(16_060);
    state.enableWake(false);
    expect(state.buttonUp(16_070)).toBeNull();
    expect([state.speaking, state.active, state.standby]).toEqual([false, false, false]);
    expect(state.begin(16_100, true)).toBe(false);
  });

  it("backs off on a flapping link without restarting voice", () => {
    const state = new Conversation();
    for (const seconds of [1, 2, 4, 8, 16, 20, 20]) {
      state.connected();
      expect(state.active).toBe(false);
      state.disconnected(false);
      expect(state.reconnectDelayMs()).toBe(seconds * 1_000);
    }
    state.connected();
    state.stable();
    state.disconnected(false);
    expect(state.reconnectDelayMs()).toBe(1_000);
  });

  it("shares one finite wake window between retries until the link is stable", () => {
    const state = new Conversation();
    state.connected();
    state.disconnected(false);
    const window = state.retryAwakeMs(5_000);
    expect(window).toBeGreaterThan(20_000);
    state.connected();
    state.disconnected(false);
    expect(state.retryAwakeMs(5_000 + window - 1)).toBe(1);
    expect(state.retryAwakeMs(5_000 + window)).toBe(0);
    expect(state.retryAwakeMs(5_000 + window * 2)).toBe(0);
    state.connected();
    state.stable();
    state.disconnected(false);
    expect(state.retryAwakeMs(5_000 + window * 3)).toBe(window);
  });
});
