import {
  CHARACTER_KIT,
  CHARACTER_SEEDS,
  CHIEF_SEED,
  characterIndex,
  isChiefSeed,
  OPTIONAL_CHARACTER_SEEDS,
} from "@dani-dex/brand/characters";

// Same seven characters, same order and same seed rules as the desktop app, so an agent looks the same on both.
// Each entry is the character's name, its natural hue in degrees, and its picture.
export interface CharacterSprite {
  name: "dani" | "sprout" | "tuft" | "sweep" | "cap" | "shades" | "bow";
  hue: number;
  art: number;
}

const ART: Record<CharacterSprite["name"], number> = {
  dani: require("../../../../assets/characters/dani.webp"),
  sprout: require("../../../../assets/characters/sprout.webp"),
  tuft: require("../../../../assets/characters/tuft.webp"),
  sweep: require("../../../../assets/characters/sweep.webp"),
  cap: require("../../../../assets/characters/cap.webp"),
  shades: require("../../../../assets/characters/shades.webp"),
  bow: require("../../../../assets/characters/bow.webp"),
};

// Names, order and base hues come from the shared kit, so they cannot drift from the desktop app.
export const CHARACTERS: readonly CharacterSprite[] = CHARACTER_KIT.map((entry) => ({
  name: entry.id,
  hue: entry.hue,
  art: ART[entry.id],
}));

export { CHARACTER_SEEDS, CHIEF_SEED, characterIndex, isChiefSeed, OPTIONAL_CHARACTER_SEEDS };

export function characterFor(seed: string): CharacterSprite {
  return CHARACTERS[characterIndex(seed)] ?? (CHARACTERS[1] as CharacterSprite);
}

export function hexHue(color: string): number | null {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!match) return null;
  const [r = 0, g = 0, b = 0] = [match[1], match[2], match[3]].map((part) => Number.parseInt(part ?? "0", 16) / 255);
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  if (delta < 0.04) return null;
  let hue = 0;
  if (max === r) hue = ((g - b) / delta) % 6;
  else if (max === g) hue = (b - r) / delta + 2;
  else hue = (r - g) / delta + 4;
  return (hue * 60 + 360) % 360;
}

/** Degrees to turn the character's own colours so it lands on the chosen colour, or null to leave it as drawn. */
export function characterTurn(seed: string, hue: number | null, color: string | null): number | null {
  const target = (color ? hexHue(color) : null) ?? hue;
  if (target === null) return null;
  return Math.round(target - characterFor(seed).hue);
}

/** The 4x5 Skia colour matrix for a CSS-style hue rotation. */
export function hueRotateMatrix(degrees: number): number[] {
  const angle = (degrees * Math.PI) / 180;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [
    0.213 + 0.787 * c - 0.213 * s,
    0.715 - 0.715 * c - 0.715 * s,
    0.072 - 0.072 * c + 0.928 * s,
    0,
    0,
    0.213 - 0.213 * c + 0.143 * s,
    0.715 + 0.285 * c + 0.14 * s,
    0.072 - 0.072 * c - 0.283 * s,
    0,
    0,
    0.213 - 0.213 * c - 0.787 * s,
    0.715 - 0.715 * c + 0.715 * s,
    0.072 + 0.928 * c + 0.072 * s,
    0,
    0,
    0,
    0,
    0,
    1,
    0,
  ];
}
