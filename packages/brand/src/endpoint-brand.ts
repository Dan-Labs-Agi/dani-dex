import type { ProviderLogoVariant } from "./provider-logo-shape";

export interface EndpointBrandInput {
  name: string;
  baseUrl: string;
  models?: readonly { id: string }[];
}

/** Order matters: the first row whose pattern matches the endpoint's host, name or model ids wins. */
const BRANDS: readonly (readonly [RegExp, ProviderLogoVariant])[] = [
  [/nvidia/iu, "nvidia"],
  [/openrouter/iu, "openrouter"],
  [/deepseek/iu, "deepseek"],
  [/anthropic|claude/iu, "claude"],
  [/moonshot|kimi/iu, "kimi"],
  [/mistral|codestral/iu, "mistral"],
  [/x\.ai|\bgrok/iu, "grok"],
  [/generativelanguage|googleapis|gemini/iu, "antigravity"],
  [/kilo/iu, "kilocode"],
  [/opencode/iu, "opencode"],
  [/openai\.com|\bopenai\b|chatgpt|\bgpt-/iu, "codex"],
];

function hostOf(baseUrl: string): string {
  try {
    return new URL(baseUrl).hostname;
  } catch {
    return baseUrl;
  }
}

/**
 * The logo of the company behind a custom endpoint, from its host and name only, never from its model ids.
 * Null when it is not a brand we have a logo for: the picker then shows a monogram of the endpoint's own name.
 */
export function endpointBrand(endpoint: EndpointBrandInput): ProviderLogoVariant | null {
  const identity = `${hostOf(endpoint.baseUrl)} ${endpoint.name}`;
  for (const [pattern, brand] of BRANDS) if (pattern.test(identity)) return brand;
  // Model ids say who made a model, not who serves it: NVIDIA NIM and OpenRouter both list deepseek and kimi models.
  // Showing the model maker's mark for the serving endpoint put a different provider's logo in the picker.
  return null;
}

/** One or two capitals from the endpoint's name, e.g. "NVIDIA NIM" gives "NN", "Groq" gives "G". */
export function endpointMonogram(name: string): string {
  const words = name
    .trim()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== "");
  const letters = words.length > 1 ? words.slice(0, 2).map((word) => word[0]) : [words[0]?.[0]];
  const text = letters.filter((letter): letter is string => letter !== undefined).join("");
  return text === "" ? "?" : text.toUpperCase();
}
