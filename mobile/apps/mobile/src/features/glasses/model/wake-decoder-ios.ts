import { pcmFromBytes, toBase64 } from "../service/bytes";
import type { WakeDecoder } from "../service/hey-dani";

/** A phrase that ended: its name, and the time from its first sound to its last. */
export interface WakePhrase {
  name: string;
  seconds: number;
}

/** The Swift side: one sherpa-onnx keyword spotter. */
export interface WakeNative {
  wakeOpen(keywords: string, trailingBlanks: number): Promise<void>;
  wakeReset(): Promise<void>;
  wakeAccept(data: string, gain: number): Promise<WakePhrase | null>;
  wakeClose(): Promise<void>;
}

// The model spells in ARPAbet, with pinyin for Chinese. This is how it hears "hey".
const HEY = ["HH EY1", "HH IY1", "h ēi"];
/** "Danny" and "Dani", and how the model hears them when they are said fast or the "n" is weak. */
const DANI = ["D AE1 N IY0", "D AH1 N IY0", "D AA1 N IY0", "D AO1 N IY0", "D AE1 M IY0", "D AE1 N IH0 NG"];

// Near names compete with the wake phrase for the same sounds, as the decoys of the Vosk grammar do on
// Android. Without them, the spotter bends such a name into the nearest wake phrase.
const NEAR_NAMES = [
  "D AE1 D IY0", // daddy
  "D IH0 N IY1 S", // denise
  "D IY1 N IY1 S",
  "D AE1 N Y", // daniel
  "D AE1 N IY0 AH0 L", // danielle
  "D AE1 N IY0 EH1 L",
  "JH AA1 N IY0", // johnny
  "JH EH1 N IY0", // jenny
  "D AA1 N AH0", // donna
  "T OW1 N IY0", // tony
];
/** Many voices say "Danny" almost like this, so it competes with less weight. */
const DENNY = "D EH1 N IY0";
/** "Okay Danny" and "hi Danny". */
const OTHER_GREETINGS = [
  "K EY1 D AE1 N IY0",
  "K EY1 D AH1 N IY0",
  "K EY1 D AA1 N IY0",
  "K EY1 D AW1 N IY0",
  "HH AY1 D AE1 N IY0",
];

const HEARD = "hey_dani";
/** The mean probability of the sounds that a match needs, from 0 to 1. */
const THRESHOLD = 0.25;

/** The same for Indian English voices, where the model hears "hey" and a soft "d". */
const HEY_DANI_PINYIN = ["h ēi d ào n ǐ", "h ēi d àn n ǐ", "h ēi r àng n ǐ"];

/** One phrase a line: its sounds, the weight of each sound, the threshold and the name of the phrase. */
const line = (sounds: string, weight: number, threshold: number, name: string) =>
  `${sounds} :${weight} #${threshold} @${name}`;
const afterHey = (names: string[]) => HEY.flatMap((hey) => names.map((name) => `${hey} ${name}`));

/**
 * A sound that the model does not know ends the app, because sherpa-onnx exits on it. The test
 * checks this list against the sounds of the model.
 */
export const WAKE_KEYWORDS = [
  ...[...afterHey(DANI), ...HEY_DANI_PINYIN].map((sounds) => line(sounds, 1, THRESHOLD, HEARD)),
  ...[...OTHER_GREETINGS, ...afterHey(NEAR_NAMES)].map((sounds) => line(sounds, 1, 0.1, "other")),
  ...afterHey([DENNY]).map((sounds) => line(sounds, 0.5, 0.1, "other")),
].join("\n");

/** More than this many frames of 40 ms without a sound end the phrase, so "hey Daniel" is not cut short. */
export const TRAILING_BLANKS = 6;

/**
 * The spotter gives a name instead of words with a confidence: it applied `THRESHOLD` itself and
 * has no number to pass on. A match is therefore certain for `HeyDani`, which still checks that the
 * phrase was followed by quiet and is fresh.
 */
const WAKE_RESULT = JSON.stringify({ text: "hey dani", result: [{ conf: 1 }, { conf: 1 }] });

const SAMPLE_RATE = 16_000;
const FRAME = (SAMPLE_RATE * 20) / 1_000;
/** What the spotter hears of the time before the first loud frame. */
const BEFORE_BYTES = (SAMPLE_RATE * 2 * 600) / 1_000;
/** Frames without speech that end a stretch: 1.2 s, less than the 1.5 s after which sherpa-onnx resets. */
const HOLD_FRAMES = 60;
/** The level of speech over the room, and the least level (RMS of PCM16) that can be speech. */
const SPEECH_OVER_ROOM = 2.5;
const SPEECH_FLOOR = 60;
/** The first guess of the room level. It falls at once, and rises by this much a frame. */
const ROOM = 150;
const ROOM_RISE = 1.005;
/** The model misses soft speech. With this, it hears it, and loud speech does not get worse. */
const GAIN = 3;
/** Frames without speech that separate two phrases. */
const PAUSE_FRAMES = 8;
/** Speech around the sounds of the phrase, in seconds. More than this means that other words came first. */
const SPARE_SPEECH = 0.4;

/**
 * Finds the stretches with speech. sherpa-onnx drops its state by itself after 1.5 s without a
 * sound, and a phrase that starts at that moment is lost. So each stretch gets a new stream, which
 * also leaves the processor alone while the room is quiet.
 */
class SpeechGate {
  private before = new Uint8Array(0);
  private room = ROOM;
  private quietFrames = 0;
  private loudFrames = 0;
  private open = false;

  clear(): void {
    this.before = new Uint8Array(0);
    this.room = ROOM;
    this.quietFrames = 0;
    this.loudFrames = 0;
    this.open = false;
  }

  /** How long the speech before this moment lasted without a pause. */
  get speech(): number {
    return (this.loudFrames * FRAME) / SAMPLE_RATE;
  }

  /** What to decode: null while the room is quiet. `starts` asks for a new stream. */
  take(pcm: Uint8Array): { pcm: Uint8Array; starts: boolean } | null {
    const loud = this.measure(pcm);
    const all = new Uint8Array(this.before.length + pcm.length);
    all.set(this.before);
    all.set(pcm, this.before.length);
    this.before = all.slice(-BEFORE_BYTES);
    if (this.open) {
      if (this.quietFrames > HOLD_FRAMES) this.open = false;
      return { pcm, starts: false };
    }
    if (!loud) return null;
    this.open = true;
    return { pcm: all, starts: true };
  }

  private measure(pcm: Uint8Array): boolean {
    const samples = pcmFromBytes(pcm);
    let loud = false;
    for (let start = 0; start < samples.length; start += FRAME) {
      const frame = samples.subarray(start, start + FRAME);
      let energy = 0;
      for (const sample of frame) energy += sample * sample;
      const level = Math.sqrt(energy / frame.length);
      if (level > Math.max(SPEECH_FLOOR, this.room * SPEECH_OVER_ROOM)) {
        loud = true;
        this.loudFrames = this.quietFrames >= PAUSE_FRAMES ? 1 : this.loudFrames + this.quietFrames + 1;
        this.quietFrames = 0;
      } else this.quietFrames++;
      this.room = Math.min(level, this.room * ROOM_RISE);
    }
    return loud;
  }
}

export function iosWakeDecoder(native: WakeNative): WakeDecoder {
  const gate = new SpeechGate();
  return {
    // The grammar is for Vosk. This engine has its own list.
    open: () => native.wakeOpen(WAKE_KEYWORDS, TRAILING_BLANKS),
    reset: () => {
      gate.clear();
      return native.wakeReset();
    },
    accept: async (pcm) => {
      const next = gate.take(pcm);
      if (!next) return null;
      if (next.starts) await native.wakeReset();
      const phrase = await native.wakeAccept(toBase64(next.pcm), GAIN);
      if (phrase?.name !== HEARD || gate.speech - phrase.seconds > SPARE_SPEECH) return null;
      return WAKE_RESULT;
    },
    close: () => {
      gate.clear();
      return native.wakeClose();
    },
  };
}
