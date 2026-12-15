import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  FLAG_REGION,
  type FlagLanguage,
  flagAsset,
} from "../../../../../packages/ui/src/features/account/language-flag";

const FLAGS = join(process.cwd(), "src", "renderer", "public", "flags");

const isLanguage = (value: string): value is FlagLanguage => value in FLAG_REGION;
const languages = (): FlagLanguage[] => Object.keys(FLAG_REGION).filter(isLanguage);

describe("the flag beside a language name", () => {
  it("is a shipped file for every language, not a glyph the system has to have", () => {
    for (const id of languages()) {
      const path = flagAsset(id, "en-US");
      expect(path).toMatch(/^\/flags\/[a-z]{2}\.svg$/u);
      expect(() => readFileSync(join(FLAGS, `${path.split("/").pop()}`), "utf8")).not.toThrow();
    }
  });

  it("never asks the system for an emoji font", () => {
    for (const id of languages()) {
      const asset = flagAsset(id, "en-US");
      expect(asset).not.toContain("data:");
      expect(asset).not.toMatch(/[\u{1F1E6}-\u{1F1FF}]/u);
    }
  });

  it("keeps the reader's own region when a flag exists for it", () => {
    expect(flagAsset("en", "en-GB")).toBe("/flags/gb.svg");
    expect(flagAsset("en", "en-US")).toBe("/flags/us.svg");
    // A region with no shipped flag falls back to the language's own rather than to a broken path.
    expect(flagAsset("en", "en-NZ")).toBe("/flags/us.svg");
    // Portuguese is pinned: the language is not the reader's region.
    expect(flagAsset("pt", "pt-PT")).toBe("/flags/br.svg");
  });
});
