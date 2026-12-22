// @vitest-environment node

import { describe, expect, it } from "vitest";
import { withoutRepeatedAnswer } from "./acp-client";

describe("a repeated answer chunk", () => {
  const answer = "Understood, Dani Dex. I'll follow the outline: short answers first, tools when they help.";

  it("drops the copy the harness sends after streaming the whole answer", () => {
    const current = `Understood. Ready to assist as Dani Dex.${answer}`;
    expect(withoutRepeatedAnswer(current, `\n\n${answer}`)).toBe("");
  });

  it("keeps a chunk that carries new text", () => {
    const current = `Understood. Ready to assist as Dani Dex.${answer}`;
    const text = "\n\nUnderstood, Dani Dex. I have noted the guidelines.";
    expect(withoutRepeatedAnswer(current, text)).toBe(text);
  });

  it("keeps short fragments, which can legitimately repeat", () => {
    expect(withoutRepeatedAnswer("Yes, done.", " done.")).toBe(" done.");
  });

  it("keeps only the note that follows a copy", () => {
    expect(withoutRepeatedAnswer(answer, `\n\n${answer}\n\nOne edit failed.`)).toBe("\n\nOne edit failed.");
    expect(withoutRepeatedAnswer(`First I look.\n\n${answer}`, `${answer}\n\nOne edit failed.`)).toBe(
      "\n\nOne edit failed.",
    );
  });
});
