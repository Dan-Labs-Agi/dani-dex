import { describe, expect, it } from "vitest";
import { CHARACTER_SEEDS, CHIEF_SEED, characterFaceUrl, OPTIONAL_CHARACTER_SEEDS } from "./character-faces";

describe("character faces", () => {
  it("gives Chief the purple king and every other seed a different character", () => {
    const king = characterFaceUrl(CHIEF_SEED);
    for (let index = 0; index < 400; index += 1) expect(characterFaceUrl(`agent-${index}`)).not.toBe(king);
  });

  it("lists six picker characters that all differ from the king and from each other", () => {
    const faces = OPTIONAL_CHARACTER_SEEDS.map(characterFaceUrl);
    expect(new Set(faces).size).toBe(6);
    expect(faces).not.toContain(characterFaceUrl(CHIEF_SEED));
    expect(CHARACTER_SEEDS.length).toBe(7);
  });
});
