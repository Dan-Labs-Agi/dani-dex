import type { Note } from "./local-tools";
import type { SecretName, StoredSettings } from "./platform";

/** What the glasses module of an earlier app version saved, with the secrets decrypted. */
export interface LegacyData {
  apiKey?: string;
  openaiKey?: string;
  fishKey?: string;
  backendToken?: string;
  model?: string;
  voice?: string;
  search?: boolean;
  backendUrl?: string;
  keepConnected?: boolean;
  address?: string;
  /** The saved notes as JSON. */
  notes?: string;
}

interface Target {
  settings: { set(patch: Partial<StoredSettings>): void };
  secrets: { set(name: SecretName, value: string): void };
  notes: { write(notes: Note[]): void };
}

const parseNotes = (json: string): Note[] => {
  try {
    const notes: unknown = JSON.parse(json);
    return Array.isArray(notes) ? (notes as Note[]) : [];
  } catch {
    return [];
  }
};

/** Moves the old data into the new stores. The caller erases the old data once this returns. */
export function migrate(legacy: LegacyData, target: Target): void {
  for (const name of ["apiKey", "openaiKey", "fishKey", "backendToken"] as const) {
    const value = legacy[name];
    if (value) target.secrets.set(name, value);
  }
  if (legacy.notes) target.notes.write(parseNotes(legacy.notes));
  // The settings go last: their file marks that the move is done.
  target.settings.set({
    model: legacy.model ?? "",
    voice: legacy.voice ?? "",
    search: legacy.search ?? false,
    backendUrl: legacy.backendUrl ?? "",
    keepConnected: legacy.keepConnected ?? false,
    address: legacy.address ?? "",
  });
}
