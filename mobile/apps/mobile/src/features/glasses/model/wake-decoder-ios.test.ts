import { describe, expect, it, vi } from "vitest";
import { pcmToBytes } from "../service/bytes";
import { iosWakeDecoder, WAKE_KEYWORDS, type WakePhrase } from "./wake-decoder-ios";

const FRAME = 320;
const tone = (frames: number, level: number) =>
  pcmToBytes(Int16Array.from({ length: frames * FRAME }, (_, i) => (i % 2 === 0 ? level : -level)));
const quiet = (frames: number) => tone(frames, 50);
const speech = (frames: number) => tone(frames, 3_000);

function phone() {
  const answers: Array<WakePhrase | null> = [];
  const native = {
    wakeOpen: vi.fn(async () => {}),
    wakeReset: vi.fn(async () => {}),
    wakeAccept: vi.fn(async (_data: string, _gain: number) => answers.shift() ?? null),
    wakeClose: vi.fn(async () => {}),
  };
  return { native, answers, decoder: iosWakeDecoder(native) };
}

/** The bytes that one call decoded. */
const length = (call: [string, number] | undefined) => atob(call?.[0] ?? "").length;

describe("the iOS wake-word decoder", () => {
  it("only uses sounds that the model knows, because sherpa-onnx ends the app on another one", () => {
    // From tokens.txt of the pinned model.
    const arpabet =
      /^(?:(?:AA|AE|AH|AO|AW|AY|EH|ER|EY|IH|IY|OW|OY|UH|UW)[012]|B|CH|D|DH|F|G|HH|JH|K|L|M|N|NG|P|R|S|SH|T|TH|V|W|Y|Z|ZH)$/;
    const pinyin = ["h", "ēi", "d", "ào", "àn", "r", "àng", "n", "ǐ"];
    for (const line of WAKE_KEYWORDS.split("\n")) {
      const match = /^(.+) :[\d.]+ #[\d.]+ @(hey_dani|other)$/.exec(line);
      expect(match, line).not.toBeNull();
      for (const sound of (match?.[1] ?? "").split(" ")) {
        expect(arpabet.test(sound) || pinyin.includes(sound), `${sound} in ${line}`).toBe(true);
      }
    }
  });

  it("decodes nothing while the room is quiet, then starts a new stream with the time before the speech", async () => {
    const { native, decoder } = phone();
    await decoder.accept(quiet(25));
    await decoder.accept(quiet(25));
    expect(native.wakeAccept).not.toHaveBeenCalled();
    await decoder.accept(speech(1));
    expect(native.wakeReset).toHaveBeenCalledOnce();
    expect(length(native.wakeAccept.mock.calls[0])).toBe(31 * FRAME * 2);
    await decoder.accept(speech(1));
    expect(native.wakeReset).toHaveBeenCalledOnce();
    expect(length(native.wakeAccept.mock.calls[1])).toBe(FRAME * 2);
    // Before sherpa-onnx resets by itself, the stretch ends. The next speech gets a stream of its own.
    for (let i = 0; i < 4; i++) await decoder.accept(quiet(25));
    const decoded = native.wakeAccept.mock.calls.length;
    await decoder.accept(quiet(25));
    expect(native.wakeAccept).toHaveBeenCalledTimes(decoded);
    await decoder.accept(speech(1));
    expect(native.wakeReset).toHaveBeenCalledTimes(2);
  });

  it("answers as the recognizer of Android does, and only for the wake phrase", async () => {
    const { answers, decoder } = phone();
    answers.push({ name: "other", seconds: 0.5 }, { name: "hey_dani", seconds: 0.5 });
    await expect(decoder.accept(speech(25))).resolves.toBeNull();
    const heard = JSON.parse((await decoder.accept(speech(10))) as string);
    expect(heard).toEqual({ text: "hey dani", result: [{ conf: 1 }, { conf: 1 }] });
  });

  it("rejects the phrase at the end of other words, but not after a pause", async () => {
    const { answers, decoder } = phone();
    answers.push(null, null, { name: "hey_dani", seconds: 0.5 });
    await decoder.accept(speech(25));
    await decoder.accept(speech(25));
    await expect(decoder.accept(quiet(15))).resolves.toBeNull();
    answers.push(null, { name: "hey_dani", seconds: 0.5 });
    await decoder.accept(speech(25));
    await expect(decoder.accept(quiet(15))).resolves.not.toBeNull();
  });

  it("forgets the audio before a reset", async () => {
    const { native, decoder } = phone();
    await decoder.accept(quiet(25));
    await decoder.reset();
    await decoder.accept(speech(1));
    expect(length(native.wakeAccept.mock.calls[0])).toBe(FRAME * 2);
  });
});
