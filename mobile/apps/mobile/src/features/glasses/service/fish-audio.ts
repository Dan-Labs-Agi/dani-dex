import { RATE, readWav16k, writeWav16k } from "./audio";
import { utf8Bytes } from "./bytes";
import { type Fetch, request } from "./http";

/**
 * Fish Audio for the glasses voice: speech-to-text for what the wearer says, and
 * text-to-speech for the short feedback lines.
 */
const API = "https://api.fish.audio/v1";
const TIMEOUT_MS = 25_000;

/** Speaks `text`; returns 16 kHz mono samples for the glasses speaker. */
export function fishSpeak(fetch: Fetch, key: string, text: string): Promise<Int16Array> {
  return request(
    fetch,
    `${API}/tts`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, model: "s1", "Content-Type": "application/json" },
      body: JSON.stringify({ text, format: "wav", sample_rate: RATE }),
    },
    TIMEOUT_MS,
    async (response) => {
      if (!response.ok) throw new Error(`Fish TTS ${response.status}`);
      return readWav16k(new Uint8Array(await response.arrayBuffer()));
    },
  );
}

const BOUNDARY = "dani-glasses-speech-7b9a0001";

/** The multipart body, built here so that every `fetch` implementation sends the same bytes. */
function form(wav: Uint8Array): Uint8Array<ArrayBuffer> {
  const field = (name: string, value: string) =>
    `--${BOUNDARY}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`;
  const head = utf8Bytes(
    `${field("language", "en")}${field("ignore_timestamps", "true")}--${BOUNDARY}\r\n` +
      'Content-Disposition: form-data; name="audio"; filename="speech.wav"\r\nContent-Type: audio/wav\r\n\r\n',
  );
  const tail = utf8Bytes(`\r\n--${BOUNDARY}--\r\n`);
  const body = new Uint8Array(head.length + wav.length + tail.length);
  body.set(head);
  body.set(wav, head.length);
  body.set(tail, head.length + wav.length);
  return body;
}

/** Transcribes 16 kHz mono speech; returns the text, possibly empty. */
export function fishTranscribe(fetch: Fetch, key: string, pcm: Int16Array): Promise<string> {
  return request(
    fetch,
    `${API}/asr`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": `multipart/form-data; boundary=${BOUNDARY}` },
      body: form(writeWav16k(pcm)),
    },
    TIMEOUT_MS,
    async (response) => {
      if (!response.ok) throw new Error(`Fish ASR ${response.status}`);
      const text = (JSON.parse(await response.text()) as { text?: unknown }).text;
      return typeof text === "string" ? text.trim() : "";
    },
  );
}
