const LEGACY_KEY =
  /^openbot(?=:|\.(?:web|appearance|transparentWindow|themePalette|chatBackground|interfaceFont|codeFont))/u;

export function adoptLegacyStorageKeys(storage: Storage): void {
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
  for (const key of keys) {
    if (key === null || !LEGACY_KEY.test(key)) continue;
    const value = storage.getItem(key);
    const next = key.replace(LEGACY_KEY, "dani-dex");
    storage.removeItem(key);
    if (value === null || storage.getItem(next) !== null) continue;
    try {
      storage.setItem(next, value);
    } catch (error) {
      storage.setItem(key, value);
      throw error;
    }
  }
}

function adoptWindowStorage(name: "localStorage" | "sessionStorage"): void {
  try {
    adoptLegacyStorageKeys(window[name]);
  } catch {
    return;
  }
}

adoptWindowStorage("localStorage");
adoptWindowStorage("sessionStorage");
