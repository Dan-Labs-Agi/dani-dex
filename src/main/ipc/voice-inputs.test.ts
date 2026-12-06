import { DEFAULT_SPEECH_SETTINGS, DUPLEX_CHAT_MODELS } from "@openbot/contracts/ipc";
import { describe, expect, it } from "vitest";

import { parseSpeechSettings } from "./voice-inputs";

describe("parseSpeechSettings", () => {
  it("accepts each duplex chat model", () => {
    for (const duplexChat of DUPLEX_CHAT_MODELS) {
      expect(parseSpeechSettings({ ...DEFAULT_SPEECH_SETTINGS, duplexChat }).duplexChat).toBe(duplexChat);
    }
  });

  it("rejects an unknown duplex chat model", () => {
    expect(() => parseSpeechSettings({ ...DEFAULT_SPEECH_SETTINGS, duplexChat: "pirate" })).toThrow(
      "Speech settings need a known model, voice, speed and pause.",
    );
  });

  it("rejects settings without a duplex chat model", () => {
    const legacy: Record<string, unknown> = { ...DEFAULT_SPEECH_SETTINGS };
    delete legacy.duplexChat;
    expect(() => parseSpeechSettings(legacy)).toThrow("Speech settings need a known model, voice, speed and pause.");
  });
});
