import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULT_SPEECH_SETTINGS } from "@openbot/contracts/ipc";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { SpeechPreferenceStore } from "./speech-preference-store";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "speech-preference-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("SpeechPreferenceStore", () => {
  it("defaults the duplex chat model for preference files written before it existed", async () => {
    const path = join(dir, "speech.json");
    const legacy: Record<string, unknown> = { version: 1, ...DEFAULT_SPEECH_SETTINGS };
    delete legacy.duplexChat;
    await writeFile(path, JSON.stringify(legacy));

    const store = new SpeechPreferenceStore(path);
    await Effect.runPromise(store.load());

    expect(store.get().duplexChat).toBe(DEFAULT_SPEECH_SETTINGS.duplexChat);
  });

  it("keeps the saved duplex chat model", async () => {
    const path = join(dir, "speech.json");
    await writeFile(path, JSON.stringify({ version: 1, ...DEFAULT_SPEECH_SETTINGS, duplexChat: "groq" }));

    const store = new SpeechPreferenceStore(path);
    await Effect.runPromise(store.load());

    expect(store.get().duplexChat).toBe("groq");
  });

  it("keeps the saved duplex chat model through a set", async () => {
    const path = join(dir, "speech.json");
    const store = new SpeechPreferenceStore(path);
    await Effect.runPromise(store.load());

    const saved = await Effect.runPromise(store.set({ ...DEFAULT_SPEECH_SETTINGS, duplexChat: "gemini" }));

    expect(saved.duplexChat).toBe("gemini");
    const reloaded = new SpeechPreferenceStore(path);
    await Effect.runPromise(reloaded.load());
    expect(reloaded.get().duplexChat).toBe("gemini");
  });
});
