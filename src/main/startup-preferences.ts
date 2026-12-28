import { loadLocale, resolveLocale } from "@dani-dex/i18n";
import { Effect } from "effect";
import { runCauseEffect } from "../backend/effect-boundary";
import { dataFilePath } from "../backend/files/data-file-path";
import { readSavedTransparentWindow } from "./appearance/appearance-service";
import { APPEARANCE_PREFERENCE_FILE, LANGUAGE_PREFERENCE_FILE } from "./application-services";
import { readLanguagePreference } from "./language-preference-store";
import { setInitialWindowGlass } from "./windows/window-appearance";

/**
 * Preference loads that have to finish before the first window exists. They live here rather than in
 * index.ts, which is over the file-size ratchet and may not grow.
 */

/** Restores the transparent-window look saved on the last run. Only macOS has the glass setting. */
export async function loadTransparentWindowPreference(userDataPath: string, transparent: boolean): Promise<void> {
  if (!transparent) return;
  const saved = await runCauseEffect(
    readSavedTransparentWindow(dataFilePath(userDataPath, APPEARANCE_PREFERENCE_FILE)),
  );
  setInitialWindowGlass(saved);
}

/**
 * Loads the saved language catalogs before the first window exists, so main-process strings are never
 * English-only while the locale resolves. English is already resident, so this costs nothing for it.
 */
export async function loadStartupLanguage(userDataPath: string, appLocale: string): Promise<void> {
  const startupLanguage = await Effect.runPromise(
    readLanguagePreference(dataFilePath(userDataPath, LANGUAGE_PREFERENCE_FILE)),
  );
  await loadLocale(resolveLocale(startupLanguage.language, appLocale));
}
