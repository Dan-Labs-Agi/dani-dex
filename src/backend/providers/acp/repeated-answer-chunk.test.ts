// @vitest-environment node

import { describe, expect, it } from "vitest";
import { isRepeatedAnswerChunk } from "./acp-client";

describe("a repeated answer chunk", () => {
  const answer = "Understood, Dani Dex. I'll follow the outline: short answers first, tools when they help.";

  it("drops the copy the harness sends after streaming the whole answer", () => {
    const current = `Understood. Ready to assist as Dani Dex.${answer}`;
    expect(isRepeatedAnswerChunk(current, `\n\n${answer}`)).toBe(true);
  });

  it("keeps a chunk that carries new text", () => {
    const current = `Understood. Ready to assist as Dani Dex.${answer}`;
    expect(isRepeatedAnswerChunk(current, "\n\nUnderstood, Dani Dex. I have noted the guidelines.")).toBe(false);
  });

  it("keeps short fragments, which can legitimately repeat", () => {
    expect(isRepeatedAnswerChunk("Yes, done.", " done.")).toBe(false);
  });
});
