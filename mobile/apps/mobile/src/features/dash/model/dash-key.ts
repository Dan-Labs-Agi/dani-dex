import * as SecureStore from "expo-secure-store";

/** ChatGPT signs in with an account. The other two take a key the owner pastes. */
export type DashProvider = "chatgpt" | "gemini" | "openrouter";
export type KeyedProvider = Exclude<DashProvider, "chatgpt">;

const KEYS: Record<KeyedProvider, string> = {
  gemini: "dani.dash.gemini-key",
  openrouter: "dani.dash.openrouter-key",
};
const CHOICE = "dani.dash.provider";
const OPTIONS = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export const loadDashKey = (provider: KeyedProvider) => SecureStore.getItemAsync(KEYS[provider], OPTIONS);
export const saveDashKey = (provider: KeyedProvider, value: string) =>
  SecureStore.setItemAsync(KEYS[provider], value, OPTIONS);
export const removeDashKey = (provider: KeyedProvider) => SecureStore.deleteItemAsync(KEYS[provider], OPTIONS);

export const loadDashChoice = () => SecureStore.getItemAsync(CHOICE, OPTIONS);
export const saveDashChoice = (provider: DashProvider) => SecureStore.setItemAsync(CHOICE, provider, OPTIONS);

/**
 * The owner's choice, else Gemini with whichever key there is, else the first provider offered.
 * Google comes before OpenRouter: it is one hop shorter, uses WebRTC and has a free tier.
 */
export function pickProvider(
  saved: string | null,
  offered: readonly DashProvider[],
  hasKey: (provider: KeyedProvider) => boolean,
): DashProvider {
  const chosen = offered.find((provider) => provider === saved);
  if (chosen && (chosen === "chatgpt" || hasKey(chosen))) return chosen;
  const keyed = (["gemini", "openrouter"] as const).find((provider) => offered.includes(provider) && hasKey(provider));
  return keyed ?? chosen ?? offered[0] ?? "gemini";
}
