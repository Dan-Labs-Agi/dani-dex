import { isDynamicRecord } from "./runtime-values";

/**
 * Per-provider options for cloud spoken replies. Values come from each provider's public API reference:
 * Cartesia (docs.cartesia.ai/api-reference/tts/bytes), Fish Audio (docs.fish.audio text-to-speech) and
 * Gradium (docs.gradium.ai text-to-speech guide). Every provider needs the user's own key (BYOK).
 */
const CLOUD_VOICE_PROVIDERS = ["cartesia", "fish", "gradium"] as const;
export type CloudVoiceProvider = (typeof CLOUD_VOICE_PROVIDERS)[number];

export interface CloudVoiceChoice {
  model: string;
  /** Provider voice id. Empty means the provider default. */
  voice: string;
  speed: number;
}
export type CloudVoiceOptions = Record<CloudVoiceProvider, CloudVoiceChoice>;

interface CloudVoiceModel {
  id: string;
  name: string;
  /** True only where the provider documents a free-tier model. */
  free: boolean;
}

interface CloudVoicePreset {
  id: string;
  name: string;
}

interface CloudVoiceCatalogEntry {
  models: readonly CloudVoiceModel[];
  voices: readonly CloudVoicePreset[];
  speeds: readonly number[];
  /** True when voices beyond the presets can be entered by id. */
  customVoice: boolean;
}

export const CLOUD_VOICE_CATALOG: Record<CloudVoiceProvider, CloudVoiceCatalogEntry> = {
  cartesia: {
    models: [
      { id: "sonic-3.6", name: "Sonic 3.6", free: false },
      { id: "sonic-3.5", name: "Sonic 3.5", free: false },
      { id: "sonic-3", name: "Sonic 3", free: false },
      { id: "sonic-latest", name: "Sonic latest", free: false },
    ],
    voices: [{ id: "f786b574-daa5-4673-aa0c-cbe3e8534c02", name: "Default" }],
    speeds: [0.6, 0.8, 1, 1.2, 1.5],
    customVoice: true,
  },
  fish: {
    models: [
      { id: "s2.1-pro-free", name: "S2.1 Pro Free", free: true },
      { id: "s2.1-pro", name: "S2.1 Pro", free: false },
      { id: "s2-pro", name: "S2 Pro", free: false },
      { id: "s3-pro", name: "S3 Pro", free: false },
      { id: "s1", name: "S1", free: false },
    ],
    voices: [{ id: "", name: "Default" }],
    speeds: [0.5, 0.75, 1, 1.25, 1.5, 2],
    customVoice: true,
  },
  gradium: {
    models: [{ id: "default", name: "Default", free: false }],
    voices: [
      { id: "Bla6SbVMczYnOhfK", name: "Marlowe · English (US)" },
      { id: "So1JQqkLvBzUhTIP", name: "Lydia · English (GB)" },
      { id: "A255XGZGUmCRQF3X", name: "Jasper · English (GB)" },
      { id: "2rvLkgYrTjtRKncj", name: "Warren · English (US)" },
      { id: "Lxc7YlPC8ckLJA8H", name: "Kelly · English (GB)" },
      { id: "W5htOuyiFI4Fwhxs", name: "Hunter · English (AU)" },
      { id: "2H4HY2CBNyJHBCrP", name: "Christina · English (US)" },
      { id: "dh0EzP6jCroK6prq", name: "Mark · English (US)" },
      { id: "56DcpvEI0Gawpidh", name: "Kaitlyn · English (US)" },
      { id: "c8BzreHTk1GG2R4z", name: "Cameron · English (US)" },
      { id: "4E45q0XDPBKgotfA", name: "Laurel · English (US)" },
      { id: "Tlp11Ya34Q22gf67", name: "Nora · English (US)" },
      { id: "EjVh4rm9ppGKOOZk", name: "Adeline · English (US)" },
      { id: "3ZFJotntJMBwFIHQ", name: "Owen · English (US)" },
      { id: "6MFfc37kq0sBjBjy", name: "Sterling · English (US)" },
      { id: "JJX6HPVbJ3415Rjk", name: "Atlantes · English (US)" },
      { id: "MsHBgVs7A2gIyIaY", name: "Tamsin · English (GB)" },
      { id: "LC6xLwZlQuCq5IFX", name: "Ailsa · English (GB)" },
      { id: "IVHW8mFDUj8eAtSF", name: "Ashkeldra · English (GB)" },
      { id: "xFGFwDSb5qLK7wGh", name: "Elliot · English (GB)" },
      { id: "RMirX4v8X2fLR8KI", name: "Alastair · English (GB)" },
      { id: "X6NceqF285Gr04gb", name: "Alfie · English (GB)" },
      { id: "PHCqsleH0VykfV4R", name: "Billie · English (AU)" },
      { id: "S0kZgDbzFrIyU5CK", name: "Bolgrim · English (AU)" },
      { id: "a3l7AVKR3UxGWE5A", name: "Bonny · English (AU)" },
      { id: "qTDxzQvD5q2bDZoz", name: "Angus · English (AU)" },
      { id: "hLAwzZqlXkIDNkvE", name: "Baxter · English (AU)" },
      { id: "50DaIdqaHE4Wf35x", name: "Brinewick · English (AU)" },
      { id: "xiTO35T9jaSpuGXd", name: "Ananya · English (IN)" },
      { id: "gxezHglRQxV1kSyR", name: "Anaya · English (IN)" },
      { id: "W1bOf5jZaA3Elp8O", name: "Chitralekha · English (IN)" },
      { id: "STOOWloIEuWX9MdI", name: "Aarav · English (IN)" },
      { id: "H8tk7fevmK5X0yzQ", name: "Agastya · English (IN)" },
      { id: "s66aKcU4KSKyjwdI", name: "Dhruv · English (IN)" },
      { id: "6oIkS98REoVZ1dEw", name: "Apolline · French (FR)" },
      { id: "4iKxBtHBRzr1YOph", name: "Lilou · French (FR)" },
      { id: "tufcG57DJMofoyQr", name: "Agathe · French (FR)" },
      { id: "aXMVwiUhITMrwPzd", name: "Arnaud · French (FR)" },
      { id: "x7b22W95zSLZopBh", name: "Timothée · French (FR)" },
      { id: "KiLmwQLBITLjM8mj", name: "Alcandre · French (FR)" },
      { id: "cmtmqnckGQdag2bY", name: "Anouk · French (CA)" },
      { id: "R4xKmu11s2Qsb5Cz", name: "Ariane · French (CA)" },
      { id: "Cci40yYymlTbTxZX", name: "Armide · French (CA)" },
      { id: "O71leZraYBGp3o4v", name: "Benoît · French (CA)" },
      { id: "lGn8lsjJbRO855UQ", name: "Carcolh · French (CA)" },
      { id: "NwyHEwJalfuCe2HN", name: "Édouard · French (CA)" },
      { id: "V1bohHluxfJ0KP3X", name: "Imke · German (DE)" },
      { id: "vPz7kQwIwbhPZLcC", name: "Merle · German (DE)" },
      { id: "XNB3MoyONUqMQgq5", name: "Aschengrimm · German (DE)" },
      { id: "yyS1KYWs6mXoEw7D", name: "Henrik · German (DE)" },
      { id: "hiWKdsc3Lvgt91t3", name: "Malte · German (DE)" },
      { id: "3ZKKapPOvuWFcw9f", name: "Anton · German (DE)" },
      { id: "uCqxlQCKi8sPHwG2", name: "Bianca · Portuguese (BR)" },
      { id: "7YBUCmsJrzuIWlCq", name: "Yasmin · Portuguese (BR)" },
      { id: "BHf9v3Kozi0ccTnZ", name: "Arcanira · Portuguese (BR)" },
      { id: "Qit9Oc9fEO9yXsVw", name: "Caio · Portuguese (BR)" },
      { id: "ZZBDmAcLvpNP7vT0", name: "Renan · Portuguese (BR)" },
      { id: "jKWLDfXUpYBhTp09", name: "Arconte · Portuguese (BR)" },
      { id: "WjnxM1AxQlo3QnLZ", name: "Carolina · Portuguese (PT)" },
      { id: "WKwj0aeum36qI5Yr", name: "Matilde · Portuguese (PT)" },
      { id: "43q5evTbAldod3uZ", name: "Benedita · Portuguese (PT)" },
      { id: "XgO859OrnhjfzS22", name: "Gonçalo · Portuguese (PT)" },
      { id: "Qh2SLeaVRtONPymr", name: "Martim · Portuguese (PT)" },
      { id: "3y8iwagpIeqbdrdX", name: "Afonso · Portuguese (PT)" },
      { id: "4701YgRXjkBcg6sL", name: "Alicia · Spanish (ES)" },
      { id: "b6FvJAiokjdqIti4", name: "Noa · Spanish (ES)" },
      { id: "pF6YPR6LzAbxwLcB", name: "Ainhoa · Spanish (ES)" },
      { id: "FaLVVqpFQcDOtq45", name: "Guillermo · Spanish (ES)" },
      { id: "0ZeGeVkXIbNr2MSq", name: "Jacobo · Spanish (ES)" },
      { id: "ZeL1KGaZ4BZ2w0Np", name: "Alvaro · Spanish (ES)" },
      { id: "7F7WIQoyDt4P3PM5", name: "Abril · Spanish (MX)" },
      { id: "bgjHXawKasVdZyfc", name: "Albahaca · Spanish (MX)" },
      { id: "33DowLRjVAoWriJ0", name: "Alondra · Spanish (MX)" },
      { id: "Cf8davBfj0nvDyvT", name: "Alan · Spanish (MX)" },
      { id: "ax7dW1XB0eiMfHgO", name: "Aldo · Spanish (MX)" },
      { id: "9W8tNDYvQqqxtf6Y", name: "Arturo · Spanish (MX)" },
    ],
    speeds: [0.75, 1, 1.25, 1.5],
    customVoice: true,
  },
};

export const DEFAULT_CLOUD_VOICE: CloudVoiceOptions = {
  cartesia: { model: "sonic-3", voice: "f786b574-daa5-4673-aa0c-cbe3e8534c02", speed: 1 },
  fish: { model: "s2-pro", voice: "", speed: 1 },
  gradium: { model: "default", voice: "Bla6SbVMczYnOhfK", speed: 1 },
};

const VOICE_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/u;

function normalizeChoice(provider: CloudVoiceProvider, value: unknown): CloudVoiceChoice {
  const fallback = DEFAULT_CLOUD_VOICE[provider];
  const catalog = CLOUD_VOICE_CATALOG[provider];
  const raw = isDynamicRecord(value) ? value : {};
  const rawModel = raw.model;
  const rawVoice = raw.voice;
  const model = catalog.models.find((item) => item.id === rawModel)?.id ?? fallback.model;
  const voice =
    typeof rawVoice === "string" && (rawVoice === "" || VOICE_ID_PATTERN.test(rawVoice)) ? rawVoice : fallback.voice;
  const speed = catalog.speeds.find((item) => item === raw.speed) ?? fallback.speed;
  return { model, voice, speed };
}

/** Never throws: anything unknown falls back to the provider default, so old settings files keep loading. */
export function normalizeCloudVoice(value: unknown): CloudVoiceOptions {
  const raw = isDynamicRecord(value) ? value : {};
  return {
    cartesia: normalizeChoice("cartesia", raw.cartesia),
    fish: normalizeChoice("fish", raw.fish),
    gradium: normalizeChoice("gradium", raw.gradium),
  };
}

export function isCloudVoiceProvider(value: string): value is CloudVoiceProvider {
  return CLOUD_VOICE_PROVIDERS.some((provider) => provider === value);
}

/** Gradium has no speed field: a negative padding_bonus speaks faster (range -4 to 4). */
export function gradiumPaddingBonus(speed: number): number {
  return Math.max(-4, Math.min(4, Math.round(-(speed - 1) * 4))) + 0;
}
