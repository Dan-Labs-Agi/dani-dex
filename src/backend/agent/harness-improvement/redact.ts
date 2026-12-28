import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import { isSecretName, redactText } from "@dani-dex/logging";
import type { JsonValue } from "./types";

/** Masks every string of a tool call's arguments, and any text under a credential-shaped name. */
export function redactValue(value: unknown, limit: number): JsonValue {
  if (typeof value === "string") return trimText(redactText(value), limit);
  if (Array.isArray(value)) return value.map((item) => redactValue(item, limit));
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (!isDynamicRecord(value)) return null;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      typeof item === "string" && isSecretName(key) ? "[redacted]" : redactValue(item, limit),
    ]),
  );
}

/** Trims a stored string, keeping the head and the tail so both ends stay readable. */
export function trimText(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const head = Math.floor(limit * 0.7);
  const tail = limit - head;
  return `${text.slice(0, head)}\n…[${text.length - limit} characters trimmed]…\n${text.slice(-tail)}`;
}
