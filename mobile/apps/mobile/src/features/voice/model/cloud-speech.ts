import { isDynamicRecord, isString } from "@dani-dex/contracts/runtime-values";

export const CLOUD_VOICE_PROVIDERS = ["cartesia", "fish", "gradium", "sarvam", "gemini", "xai"] as const;
export type CloudVoiceProvider = (typeof CLOUD_VOICE_PROVIDERS)[number];

export const CLOUD_VOICE_NAMES: Record<CloudVoiceProvider, string> = {
  cartesia: "Cartesia",
  fish: "Fish Audio",
  gradium: "Gradium",
  sarvam: "Sarvam",
  gemini: "Google Gemini",
  xai: "xAI",
};

export const CLOUD_VOICE_KEY_PAGES: Record<CloudVoiceProvider, string> = {
  cartesia: "https://play.cartesia.ai/keys",
  fish: "https://fish.audio/app/api-keys/",
  gradium: "https://gradium.ai",
  sarvam: "https://dashboard.sarvam.ai",
  gemini: "https://aistudio.google.com/apikey",
  xai: "https://console.x.ai",
};

export const CLOUD_SAMPLE_RATE = 24_000;
const CARTESIA_VERSION = "2026-08-14";

export function isCloudVoiceProvider(value: unknown): value is CloudVoiceProvider {
  return CLOUD_VOICE_PROVIDERS.some((provider) => provider === value);
}

export type CloudVoiceFailure = "invalid-key" | "network" | "failed";

export class CloudVoiceError extends Error {
  constructor(readonly code: CloudVoiceFailure) {
    super(code);
  }
}

interface Call {
  url: string;
  headers: Record<string, string>;
  body: object;
  decode?: (body: Uint8Array) => Uint8Array | null;
}

export function base64Bytes(value: string): Uint8Array {
  const text = atob(value);
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index++) bytes[index] = text.charCodeAt(index);
  return bytes;
}

function parseJson(body: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    return null;
  }
}

/** Returns the sample bytes of a WAV file, or the input when it has no WAV header. */
export function wavPcm(wav: Uint8Array): Uint8Array {
  const text = (start: number) => String.fromCharCode(...wav.subarray(start, start + 4));
  if (wav.length < 12 || text(0) !== "RIFF" || text(8) !== "WAVE") return wav;
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  let offset = 12;
  while (offset + 8 <= wav.length) {
    const size = view.getUint32(offset + 4, true);
    if (text(offset) === "data") return wav.subarray(offset + 8, Math.min(wav.length, offset + 8 + size));
    offset += 8 + size + (size & 1);
  }
  return wav;
}

export function geminiAudio(body: Uint8Array): Uint8Array | null {
  const answer = parseJson(body);
  if (!isDynamicRecord(answer) || !Array.isArray(answer.candidates)) return null;
  const first: unknown = answer.candidates[0];
  const content = isDynamicRecord(first) ? first.content : null;
  const parts = isDynamicRecord(content) && Array.isArray(content.parts) ? content.parts : [];
  for (const part of parts) {
    const data = isDynamicRecord(part) && isDynamicRecord(part.inlineData) ? part.inlineData.data : null;
    if (isString(data)) return base64Bytes(data);
  }
  return null;
}

export function sarvamAudio(body: Uint8Array): Uint8Array | null {
  const answer = parseJson(body);
  const first = isDynamicRecord(answer) && Array.isArray(answer.audios) ? answer.audios[0] : null;
  return isString(first) ? wavPcm(base64Bytes(first)) : null;
}

export function cloudSpeechCall(provider: CloudVoiceProvider, key: string, text: string): Call {
  switch (provider) {
    case "cartesia":
      return {
        url: "https://api.cartesia.ai/tts/bytes",
        headers: { "X-API-Key": key, "Cartesia-Version": CARTESIA_VERSION },
        body: {
          model_id: "sonic-3",
          transcript: text,
          voice: { mode: "id", id: "f786b574-daa5-4673-aa0c-cbe3e8534c02" },
          generation_config: { speed: 1 },
          output_format: { container: "raw", encoding: "pcm_s16le", sample_rate: CLOUD_SAMPLE_RATE },
        },
      };
    case "fish":
      return {
        url: "https://api.fish.audio/v1/tts",
        headers: { Authorization: `Bearer ${key}`, model: "s2-pro" },
        body: { text, format: "pcm", sample_rate: CLOUD_SAMPLE_RATE, prosody: { speed: 1 } },
      };
    case "gradium":
      return {
        url: "https://api.gradium.ai/api/speech/tts",
        headers: { "x-api-key": key },
        body: {
          text,
          voice_id: "Bla6SbVMczYnOhfK",
          model_name: "default",
          only_audio: true,
          output_format: `pcm_${CLOUD_SAMPLE_RATE}`,
        },
      };
    case "sarvam":
      return {
        url: "https://api.sarvam.ai/text-to-speech",
        headers: { "api-subscription-key": key },
        body: {
          text,
          target_language_code: "en-IN",
          speaker: "shubh",
          model: "bulbul:v3",
          speech_sample_rate: CLOUD_SAMPLE_RATE,
          output_audio_codec: "wav",
        },
        decode: sarvamAudio,
      };
    case "gemini":
      return {
        url: "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent",
        headers: { "x-goog-api-key": key },
        body: {
          contents: [{ parts: [{ text }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } },
          },
        },
        decode: geminiAudio,
      };
    case "xai":
      return {
        url: "https://api.x.ai/v1/tts",
        headers: { Authorization: `Bearer ${key}` },
        body: {
          text,
          voice_id: "eve",
          language: "auto",
          output_format: { codec: "pcm", sample_rate: CLOUD_SAMPLE_RATE },
        },
      };
  }
}

export async function cloudSpeech(
  provider: CloudVoiceProvider,
  key: string,
  text: string,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
): Promise<Uint8Array> {
  const call = cloudSpeechCall(provider, key, text);
  let response: Response;
  try {
    response = await fetcher(call.url, {
      method: "POST",
      headers: { ...call.headers, "Content-Type": "application/json", Accept: "*/*" },
      body: JSON.stringify(call.body),
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new CloudVoiceError("network");
  }
  if (!response.ok)
    throw new CloudVoiceError(response.status === 401 || response.status === 403 ? "invalid-key" : "failed");
  const body = new Uint8Array(await response.arrayBuffer());
  const pcm = call.decode ? call.decode(body) : body;
  if (!pcm || pcm.byteLength < 2) throw new CloudVoiceError("failed");
  return new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength & ~1);
}

export async function testCloudKey(provider: CloudVoiceProvider, key: string): Promise<void> {
  await cloudSpeech(provider, key, "Hello.", new AbortController().signal);
}
