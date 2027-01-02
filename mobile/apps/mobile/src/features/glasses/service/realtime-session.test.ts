import { beforeEach, describe, expect, it } from "vitest";
import { Resampler24to16 } from "./audio";
import { fromBase64, pcmToBytes, toBase64 } from "./bytes";
import { GlassesMic } from "./glasses-mic";
import { REALTIME_MODEL, type RealtimeListener, RealtimeSession } from "./realtime-session";
import { filled } from "./test-support";
import { VoiceFrames } from "./voice-frames";

let sent: string[];
let models: string[];
let speech: boolean[];
let playback: Int16Array[];
let errors: string[];
let proposals: string[];
let interrupts: number;
let backlogMs: number;
let now: number;
let session: RealtimeSession;

beforeEach(() => {
  sent = [];
  models = [];
  speech = [];
  playback = [];
  errors = [];
  proposals = [];
  interrupts = 0;
  backlogMs = 0;
  now = 1_000;
  const resampler = new Resampler24to16();
  const listener: RealtimeListener = {
    onReady: (model) => models.push(model),
    onSpeech: (active) => speech.push(active),
    onPlayback: (samples) => {
      playback.push(resampler.process(samples));
      return backlogMs;
    },
    onInterrupt: () => {
      interrupts++;
      resampler.reset();
    },
    onTask: (text) => proposals.push(text),
    onVoiceError: (message) => errors.push(message),
  };
  session = new RealtimeSession(
    listener,
    (message) => sent.push(message),
    () => now,
  );
});

const events = (type: string) => sent.map((text) => JSON.parse(text)).filter((event) => event.type === type);
const receive = (event: object) => session.receive(JSON.stringify(event));
const pcm16 = (sample: number, ms: number) => pcmToBytes(filled(ms * 24, sample));
const audio = (sample: number, ms: number) => toBase64(pcm16(sample, ms));

function handshake() {
  const format = { format: { type: "audio/pcm", rate: 24_000 } };
  const settings = { type: "realtime", model: REALTIME_MODEL, audio: { input: format, output: format } };
  receive({ type: "session.created", session: settings });
  expect(session.ready).toBe(false);
  expect(models).toEqual([]);
  session.append(pcm16(123, 20));
  expect(events("input_audio_buffer.append")).toEqual([]);
  const updates = events("session.update");
  expect(updates).toHaveLength(1);
  const update = updates[0].session;
  expect(update.type).toBe("realtime");
  for (const direction of ["input", "output"]) {
    expect(update.audio[direction].format).toEqual({ type: "audio/pcm", rate: 24_000 });
  }
  expect(update.audio.input.turn_detection).toMatchObject({ interrupt_response: true, create_response: true });
  receive({ type: "session.updated", session: settings });
  expect(session.ready).toBe(true);
  expect(models).toEqual([REALTIME_MODEL]);
}

const response = (turn: number) =>
  receive({ type: "response.created", response: { id: `resp_Audio${turn}`, status: "in_progress" } });

const delta = (turn: number, encoded: string) =>
  receive({
    type: "response.output_audio.delta",
    response_id: `resp_Audio${turn}`,
    item_id: `item_Reply${turn}`,
    output_index: 0,
    content_index: 0,
    delta: encoded,
  });

function startBackloggedReply() {
  handshake();
  response(1);
  backlogMs = 60;
  delta(1, audio(4000, 100));
  expect(playback.map((p) => p.length)).toEqual([1_600]);
}

function expectInterrupted(heardMs: number) {
  expect(interrupts).toBe(1);
  expect(events("conversation.item.truncate")).toEqual([
    expect.objectContaining({ item_id: "item_Reply1", content_index: 0, audio_end_ms: heardMs }),
  ]);
  delta(1, audio(4000, 20));
  expect(playback).toHaveLength(1);
  expect(errors).toEqual([]);
}

function speechStarted() {
  receive({ type: "input_audio_buffer.speech_started", item_id: "item_Speech2", audio_start_ms: 100 });
  expect(speech).toEqual([true]);
}

function expectFreshTurn() {
  receive({ type: "input_audio_buffer.speech_stopped", item_id: "item_Speech2", audio_end_ms: 900 });
  expect(speech).toEqual([true, false]);
  backlogMs = 0;
  response(2);
  delta(1, audio(4000, 20));
  delta(2, audio(0, 20));
  expect(playback).toHaveLength(2);
  expect(playback.at(-1)).toEqual(new Int16Array(320));
  expect(errors).toEqual([]);
}

describe("OpenAI Realtime session", () => {
  it("keeps sending glasses audio at 24 kHz while the reply plays at 16 kHz", () => {
    handshake();
    const frames = new VoiceFrames();
    frames.ready();
    const mic = new GlassesMic((samples, count) => {
      expect(frames.append(samples, count)).toBe(true);
      session.append(frames.take(24_000));
    });
    // Step index 0: high nibble 1 adds one to the predictor, then zero codes hold it.
    const packet = new Uint8Array(165);
    packet[0] = 42;
    packet[2] = 0x33;
    packet[3] = 0x12;
    packet[5] = 0x10;
    expect(mic.receive(packet)).toBe(true);
    response(1);
    delta(1, audio(-0x1234, 20));
    expect(playback).toHaveLength(1);
    expect(playback[0]).toHaveLength(320);
    expect(playback[0]).toEqual(new Resampler24to16().process(filled(480, -0x1234)));

    now += 20;
    packet[0] = 43;
    packet[2] = 0x34;
    expect(mic.receive(packet)).toBe(true);
    const appends = events("input_audio_buffer.append");
    expect(appends).toHaveLength(2);
    expect(fromBase64(appends[0].audio)).toEqual(pcm16(0x1234, 20));
    // The interpolator carries the previous frame's final sample across the boundary.
    const next = pcm16(0x1235, 20);
    next[0] = 0x34;
    expect(fromBase64(appends[1].audio)).toEqual(next);
    expect(errors).toEqual([]);
  });

  it("truncates unheard audio at speech start and plays the fresh response after it", () => {
    startBackloggedReply();
    speechStarted();
    expectInterrupted(40);
    expect(events("response.cancel")).toEqual([]); // Server VAD already cancels the reply.
    expectFreshTurn();
  });

  it("cancels the active response on a manual interrupt and drops late audio", () => {
    startBackloggedReply();
    now += 20;
    session.interrupt();
    expect(events("response.cancel").map((e) => e.response_id)).toEqual(["resp_Audio1"]);
    expectInterrupted(60);
    speechStarted();
    expectFreshTurn();
  });

  it("still truncates unheard glasses playback of a completed response", () => {
    startBackloggedReply();
    receive({ type: "response.done", response: { id: "resp_Audio1", status: "completed", output: [] } });
    session.backlog(25);
    now += 5;
    session.interrupt();
    expectInterrupted(80);
    expect(events("response.cancel")).toEqual([]);
  });

  it("does not let an interrupted tool reply speak over the next question", () => {
    handshake();
    speechStarted();
    receive({ type: "input_audio_buffer.speech_stopped" });
    response(1);
    receive({
      type: "response.done",
      response: {
        id: "resp_Audio1",
        status: "completed",
        output: [
          {
            type: "function_call",
            status: "completed",
            call_id: "call_1",
            name: "propose_phone_task",
            arguments: '{"text":"Open Maps"}',
          },
        ],
      },
    });
    expect(proposals).toEqual(["Open Maps"]);
    expect(events("response.create")).toHaveLength(1);
    receive({ type: "input_audio_buffer.speech_started" });
    receive({ type: "input_audio_buffer.speech_stopped" });
    response(2);
    delta(2, audio(900, 20));
    expect(playback).toEqual([]);
    expect(events("response.cancel").map((e) => e.response_id)).toEqual(["resp_Audio2"]);
    response(3);
    delta(3, audio(800, 20));
    expect(playback.map((p) => p.length)).toEqual([320]);
    expect(errors).toEqual([]);
  });

  it("never releases buffered microphone audio on a mismatched PCM format", () => {
    receive({ type: "session.created", session: { type: "realtime" } });
    receive({
      type: "session.updated",
      session: {
        type: "realtime",
        audio: {
          input: { format: { type: "audio/pcm", rate: 16_000 } },
          output: { format: { type: "audio/pcm", rate: 24_000 } },
        },
      },
    });
    session.append(pcm16(400, 20));
    expect(session.ready).toBe(false);
    expect(events("input_audio_buffer.append")).toEqual([]);
    expect(errors).toHaveLength(1);
  });

  it("does not echo private input in server errors or release more audio", () => {
    handshake();
    receive({ type: "error", error: { code: "invalid_api_key", message: "private test value" } });
    expect(errors).toHaveLength(1);
    expect(errors[0]).not.toContain("private test value");
    session.append(pcm16(200, 20));
    expect(events("input_audio_buffer.append")).toEqual([]);
  });

  it.each([
    ["invalid_api_key", "rejected the API key"],
    ["insufficient_quota", "limit reached"],
    ["model_not_found", "does not have access"],
    ["anything_else", "could not continue"],
  ])("explains the server error %s once", (code, part) => {
    handshake();
    receive({ type: "error", error: { code } });
    expect(errors).toEqual([expect.stringContaining(part)]);
  });

  it.each(["%%%%", "AQ=="])("reports unusable audio %s without playing it", (encoded) => {
    handshake();
    response(1);
    delta(1, encoded);
    expect(playback).toEqual([]);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.trim()).not.toBe("");
  });
});
