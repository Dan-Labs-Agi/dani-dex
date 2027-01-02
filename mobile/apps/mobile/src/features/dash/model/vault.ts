import * as SecureStore from "expo-secure-store";
import { placeholderId } from "../agent/placeholders";
import { typeable } from "../agent/typeable";
import { native } from "./native-module";

/**
 * Secrets the agent can use but never see. Each value is sealed by the native vault key, which only
 * works shortly after the owner unlocks, and only native code ever opens one. Labels are kept so
 * models can choose by name.
 */
const INDEX = "dani.dash.vault";
const OPTIONS = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
/** Payment secrets are refused outright: the owner types those themselves. */
const BANNED = ["upi", "cvv", "cvc", "atm", "mpin", "card", "otp", "bank pin", "debit", "credit"];

export const VAULT_KINDS = ["LOGIN", "WIFI", "NOTE"] as const;
export type VaultKind = (typeof VAULT_KINDS)[number];

export interface VaultEntry {
  id: string;
  label: string;
  kind: VaultKind;
  /** Only these apps may receive the value. */
  apps: string[];
}

export type VaultProblem = "payment" | "empty" | "apps" | "characters" | "locked" | "unavailable";

export class VaultError extends Error {
  constructor(
    readonly problem: VaultProblem,
    /** The payment word that was refused. */
    readonly word = "",
  ) {
    super(problem);
  }
}

export const bannedWord = (label: string): string | null =>
  BANNED.find((word) => label.toLowerCase().includes(word)) ?? null;

const valueKey = (id: string) => `${INDEX}.${id}`;

/** The stored index. The first read moves what the Kotlin vault saved, still sealed. */
function readIndex(): string | null {
  const stored = SecureStore.getItem(INDEX, OPTIONS);
  if (stored !== null) return stored;
  const old = native?.legacyVault();
  if (!old) return null;
  for (const [id, blob] of Object.entries(old.values)) SecureStore.setItem(valueKey(id), blob, OPTIONS);
  SecureStore.setItem(INDEX, old.index, OPTIONS);
  native?.forgetLegacyVault();
  return old.index;
}

export function vaultEntries(): VaultEntry[] {
  const raw = readIndex();
  return raw === null ? [] : (JSON.parse(raw) as VaultEntry[]);
}

const writeIndex = (entries: VaultEntry[]) => SecureStore.setItem(INDEX, JSON.stringify(entries), OPTIONS);

function uniqueId(entries: VaultEntry[], base: string): string {
  const taken = new Set(entries.map((entry) => entry.id));
  if (!taken.has(base)) return base;
  for (let n = 2; n <= 99; n += 1) {
    const id = `${base.slice(0, 29)}_${n}`;
    if (!taken.has(id)) return id;
  }
  throw new VaultError("unavailable");
}

/** Seals and stores `value`. */
export function saveSecret(label: string, kind: VaultKind, apps: string[], value: string): VaultEntry {
  const word = bannedWord(label);
  if (word !== null) throw new VaultError("payment", word);
  if (!value) throw new VaultError("empty");
  if (!apps.length) throw new VaultError("apps");
  if (!native) throw new VaultError("unavailable");
  // The iPhone's keyboard control could not type it, and a changed secret is no use.
  if (native.ios && typeable(value) !== value) throw new VaultError("characters");
  const blob = native.vaultSeal(value);
  if (blob === null) throw new VaultError("locked");
  const entries = vaultEntries();
  const entry = { id: uniqueId(entries, placeholderId(label)), label: label.trim(), kind, apps };
  SecureStore.setItem(valueKey(entry.id), blob, OPTIONS);
  writeIndex([...entries, entry]);
  return entry;
}

export async function deleteSecret(id: string): Promise<void> {
  writeIndex(vaultEntries().filter((entry) => entry.id !== id));
  await SecureStore.deleteItemAsync(valueKey(id), OPTIONS);
}

/** Types the secret into the focused field. False when any check refuses; nothing is returned or logged. */
export async function fillSecret(id: string): Promise<boolean> {
  const entry = vaultEntries().find((candidate) => candidate.id === id);
  const blob = entry ? SecureStore.getItem(valueKey(id), OPTIONS) : null;
  if (!native || !entry || blob === null) return false;
  // iOS does not tell which app is in front, so the owner says yes to each fill instead.
  if (native.ios) return native.ios.vaultFill(entry.label, blob);
  return native.vaultFill(entry.id, blob, entry.apps);
}
