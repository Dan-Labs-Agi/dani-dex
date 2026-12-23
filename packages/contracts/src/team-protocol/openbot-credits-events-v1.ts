import { isDynamicRecord } from "../runtime-values";

export const DANI_DEX_CREDITS_EVENTS_CAPABILITY = "openbot-credits-events-v1";

export type DaniDexCreditsEvent = { type: "openbot-credits-changed" };

export function daniDexCreditsEvent(value: unknown): DaniDexCreditsEvent | null {
  if (!isDynamicRecord(value) || value.type !== "openbot-credits-changed") return null;
  return { type: "openbot-credits-changed" };
}
