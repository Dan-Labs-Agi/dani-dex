// @vitest-environment node

import { CLOUD_VOICE_CATALOG, DEFAULT_CLOUD_VOICE, normalizeCloudVoice } from "@dani-dex/contracts/voice-providers";
import { describe, expect, it } from "vitest";
import { gradiumLocales, gradiumVoicesFor } from "./gradium-voice-lists";
import { GRADIUM_VOICES } from "./gradium-voices";

describe("Gradium voice catalog", () => {
  it("lists each voice once with an id the settings accept", () => {
    expect(new Set(GRADIUM_VOICES.map(([id]) => id)).size).toBe(GRADIUM_VOICES.length);
    for (const [id] of GRADIUM_VOICES) {
      expect(normalizeCloudVoice({ gradium: { voice: id } }).gradium.voice).toBe(id);
    }
  });

  it("contains the default voice and every preset", () => {
    const ids = new Set(GRADIUM_VOICES.map(([id]) => id));
    expect(ids.has(DEFAULT_CLOUD_VOICE.gradium.voice)).toBe(true);
    for (const preset of CLOUD_VOICE_CATALOG.gradium.voices) expect(ids.has(preset.id)).toBe(true);
  });

  it("groups voices by locale without losing any", () => {
    const locales = gradiumLocales(GRADIUM_VOICES);
    expect(locales).toContain("English (US)");
    const total = locales.reduce((sum, locale) => sum + gradiumVoicesFor(GRADIUM_VOICES, locale).length, 0);
    expect(total).toBe(GRADIUM_VOICES.length);
  });
});
