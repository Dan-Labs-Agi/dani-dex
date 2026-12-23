import { isChiefSeed } from "@dani-dex/brand/characters";
import {
  AVATAR_HUES,
  CHIEF_ONLY_AVATAR_HUES,
  isChiefOnlyAvatarColor,
  isChiefOnlyAvatarHue,
  OTHER_AGENT_AVATAR_HUES,
} from "@dani-dex/contracts/ipc";
import { describe, expect, it } from "vitest";

describe("purple and the crown belong to Chief of Staff", () => {
  it("keeps only non-purple hues for other agents", () => {
    expect(CHIEF_ONLY_AVATAR_HUES).toEqual([245, 280, 320]);
    expect(OTHER_AGENT_AVATAR_HUES).toHaveLength(AVATAR_HUES.length - 3);
    for (const hue of OTHER_AGENT_AVATAR_HUES) expect(isChiefOnlyAvatarHue(hue)).toBe(false);
    expect(isChiefOnlyAvatarHue(null)).toBe(false);
  });

  it("treats a purple custom color as Chief's", () => {
    expect(isChiefOnlyAvatarColor("#8b5cf6")).toBe(true);
    expect(isChiefOnlyAvatarColor("#22c55e")).toBe(false);
  });

  it("recognises Chief's seed", () => {
    expect(isChiefSeed("chief")).toBe(true);
    expect(isChiefSeed("agent-1234")).toBe(false);
  });
});
