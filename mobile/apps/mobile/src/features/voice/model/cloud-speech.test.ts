import { describe, expect, it } from "vitest";
import {
  CLOUD_VOICE_PROVIDERS,
  CloudVoiceError,
  cloudSpeech,
  cloudSpeechCall,
  geminiAudio,
  sarvamAudio,
  wavPcm,
} from "./cloud-speech";

const pcm = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

function wav(samples: Uint8Array): Uint8Array {
  const out = new Uint8Array(44 + samples.length);
  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) out[at + i] = value.charCodeAt(i);
  };
  text(0, "RIFF");
  text(8, "WAVE");
  text(12, "fmt ");
  text(36, "data");
  new DataView(out.buffer).setUint32(40, samples.length, true);
  out.set(samples, 44);
  return out;
}

const reply = (body: BodyInit, status = 200) => (async () => new Response(body, { status })) as typeof fetch;

describe("cloud speech", () => {
  it("builds a call for every provider with the key in a header", () => {
    for (const provider of CLOUD_VOICE_PROVIDERS) {
      const call = cloudSpeechCall(provider, "test-key", "Hi");
      expect(call.url.startsWith("https://")).toBe(true);
      expect(JSON.stringify(call.headers)).toContain("test-key");
      expect(JSON.stringify(call.body)).toContain("Hi");
    }
  });
  it("returns raw audio for Cartesia", async () => {
    const out = await cloudSpeech("cartesia", "k", "Hi", new AbortController().signal, reply(pcm));
    expect([...out]).toEqual([...pcm]);
  });
  it("reads Gemini inline audio", async () => {
    const body = JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { data: b64(pcm) } }] } }] });
    const out = await cloudSpeech("gemini", "k", "Hi", new AbortController().signal, reply(body));
    expect([...out]).toEqual([...pcm]);
    expect(geminiAudio(new TextEncoder().encode("nope"))).toBeNull();
  });
  it("unwraps the Sarvam wav", () => {
    const body = new TextEncoder().encode(JSON.stringify({ audios: [b64(wav(pcm))] }));
    expect([...(sarvamAudio(body) ?? [])]).toEqual([...pcm]);
    expect([...wavPcm(wav(pcm))]).toEqual([...pcm]);
    expect([...wavPcm(pcm)]).toEqual([...pcm]);
  });
  it("maps a refused key", async () => {
    await expect(cloudSpeech("fish", "k", "Hi", new AbortController().signal, reply("no", 401))).rejects.toMatchObject({
      code: "invalid-key",
    });
    await expect(cloudSpeech("fish", "k", "Hi", new AbortController().signal, reply("no", 500))).rejects.toBeInstanceOf(
      CloudVoiceError,
    );
  });
});
