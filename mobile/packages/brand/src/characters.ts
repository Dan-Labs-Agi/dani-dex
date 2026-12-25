// The Dani Dex character kit. Dani Dex and Dani Mobile both read this one file, so every agent gets the same
// character, name, base colour and seed rules on desktop and on the phone. Only Chief, the first agent, is purple
// and wears the crown. The other six are one drawing each and only change colour.
export type CharacterId = "dani" | "sprout" | "tuft" | "sweep" | "cap" | "shades" | "bow";

export interface CharacterKitEntry {
  id: CharacterId;
  /** Name shown to people. The purple crowned one is Chief. */
  name: string;
  /** The hue of the drawing in degrees, used as the starting point for colour changes. */
  hue: number;
  crown: boolean;
}

export const CHARACTER_KIT: readonly CharacterKitEntry[] = [
  { id: "dani", name: "Chief", hue: 268, crown: true },
  { id: "sprout", name: "Sprout", hue: 181, crown: false },
  { id: "tuft", name: "Tuft", hue: 205, crown: false },
  { id: "sweep", name: "Sweep", hue: 150, crown: false },
  { id: "cap", name: "Cap", hue: 29, crown: false },
  { id: "shades", name: "Shades", hue: 343, crown: false },
  { id: "bow", name: "Bow", hue: 322, crown: false },
];

function seedIndex(seed: string): number {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % CHARACTER_KIT.length;
}

/** One seed per character, in kit order, so a picker can list each one once. */
export const CHARACTER_SEEDS: readonly string[] = CHARACTER_KIT.map((_, index) => {
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const seed = `character:${attempt}`;
    if (seedIndex(seed) === index) return seed;
  }
  return "character";
});

export const CHIEF_SEED: string = CHARACTER_SEEDS[0] ?? "character";
export const OPTIONAL_CHARACTER_SEEDS: readonly string[] = CHARACTER_SEEDS.slice(1);

export function isChiefSeed(seed: string): boolean {
  return seed === CHIEF_SEED || seed === "chief";
}

/** Index into CHARACTER_KIT for a seed. Only Chief's seed lands on the crowned character. */
export function characterIndex(seed: string): number {
  if (isChiefSeed(seed)) return 0;
  const index = seedIndex(seed);
  if (index !== 0) return index;
  let hash = 0;
  for (const char of seed) hash = (hash * 17 + char.charCodeAt(0)) >>> 0;
  return 1 + (hash % (CHARACTER_KIT.length - 1));
}

export function characterKitEntry(seed: string): CharacterKitEntry {
  return (
    CHARACTER_KIT[characterIndex(seed)] ?? CHARACTER_KIT[1] ?? { id: "sprout", name: "Sprout", hue: 181, crown: false }
  );
}
