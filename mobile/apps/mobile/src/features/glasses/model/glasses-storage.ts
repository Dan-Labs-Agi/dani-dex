import { Directory, File, Paths } from "expo-file-system";
import * as SecureStore from "expo-secure-store";
import type { Note } from "../service/local-tools";
import { type LegacyData, migrate } from "../service/migration";
import type { GlassesDevice, SecretName, StoredSettings } from "../service/platform";

const DEFAULTS: StoredSettings = {
  model: "",
  voice: "",
  search: false,
  backendUrl: "",
  keepConnected: false,
  address: "",
};
// Readable once the phone was unlocked, so that a locked phone in a pocket still has the keys.
const OPTIONS = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

const secretKey = (name: SecretName) => `glasses.${name}`;

const folder = () => new Directory(Paths.document, "glasses");
const file = (name: string) => new File(folder(), name);

function readJson<T>(name: string): T | null {
  const source = file(name);
  if (!source.exists) return null;
  try {
    return JSON.parse(source.textSync()) as T;
  } catch {
    return null;
  }
}

function writeJson(name: string, value: unknown): void {
  folder().create({ idempotent: true, intermediates: true });
  file(name).writeSync(JSON.stringify(value));
}

export interface LegacyStore {
  /** Null when there is nothing from an earlier version. */
  readLegacy(): LegacyData | null;
  clearLegacy(): void;
}

/** Settings and notes in the app's files, keys in the secure store. Both survive app updates. */
export function glassesStorage(legacy: LegacyStore): Pick<GlassesDevice, "settings" | "secrets" | "notes"> {
  let cached: StoredSettings | null = null;
  const secretCache = new Map<SecretName, string>();

  const secrets: GlassesDevice["secrets"] = {
    get(name) {
      let value = secretCache.get(name);
      if (value === undefined) {
        try {
          value = SecureStore.getItem(secretKey(name), OPTIONS) ?? "";
        } catch {
          return ""; // The key store lost its key; the user enters the secret again.
        }
        secretCache.set(name, value);
      }
      return value;
    },
    set(name, value) {
      SecureStore.setItem(secretKey(name), value, OPTIONS);
      secretCache.set(name, value);
    },
  };

  const notes: GlassesDevice["notes"] = {
    read: () => readJson<Note[]>("notes.json") ?? [],
    write: (next) => writeJson("notes.json", next),
  };

  const write = (patch: Partial<StoredSettings>) => {
    cached = { ...DEFAULTS, ...cached, ...patch };
    writeJson("settings.json", cached);
  };

  let loaded = false;
  const load = (): StoredSettings => {
    if (!loaded) {
      cached = readJson<StoredSettings>("settings.json");
      if (!cached) {
        const old = legacy.readLegacy();
        if (old) {
          migrate(old, { settings: { set: write }, secrets, notes });
          legacy.clearLegacy();
        }
      }
      loaded = true;
    }
    return { ...DEFAULTS, ...cached };
  };

  return {
    settings: {
      get: load,
      set: (patch) => {
        load();
        write(patch);
      },
    },
    secrets: {
      get: (name) => {
        load();
        return secrets.get(name);
      },
      set: (name, value) => {
        load();
        secrets.set(name, value);
      },
    },
    notes: {
      read: () => {
        load();
        return notes.read();
      },
      write: (next) => {
        load();
        notes.write(next);
      },
    },
  };
}
