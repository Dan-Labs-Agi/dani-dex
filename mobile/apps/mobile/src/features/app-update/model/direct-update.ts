import { useEffect } from "react";
import { AppState } from "react-native";
import { create } from "zustand";
import { isAndroid } from "@/shared/lib/platform";

/** Where the Android build publishes itself. The file is replaced in place on every build. */
export const DIRECT_UPDATE_URL = "https://dl.dani.danlab.dev/android/latest.json";
export const DIRECT_APK_URL = "https://dl.dani.danlab.dev/android/dani-dex.apk";

/** The commit this build was made from. CI sets it. Local and dev builds have none and never prompt. */
export const BUILD_SHA = process.env.EXPO_PUBLIC_BUILD_SHA ?? "";

const CHECK_TIMEOUT_MS = 10_000;
const CHECK_INTERVAL_MS = 5 * 60_000;

async function fetchDirectVersion(): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
  try {
    const response = await fetch(`${DIRECT_UPDATE_URL}?t=${Date.now()}`, { signal: controller.signal });
    if (!response.ok) return null;
    const body: unknown = await response.json();
    if (typeof body !== "object" || body === null) return null;
    const sha = (body as { sha?: unknown }).sha;
    return typeof sha === "string" && sha.length >= 7 ? sha : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

type DirectUpdateState = {
  latest: string | null;
  checking: boolean;
  checkedAt: number;
  failed: boolean;
  progress: number | null;
};

export const useDirectUpdateState = create<DirectUpdateState>(() => ({
  latest: null,
  checking: false,
  checkedAt: 0,
  failed: false,
  progress: null,
}));

/** Ask the download server for the newest build. Throttled unless forced. */
export async function checkDirectUpdate(force = false): Promise<void> {
  if (!isAndroid || __DEV__) return;
  const state = useDirectUpdateState.getState();
  if (state.checking || (!force && Date.now() - state.checkedAt < CHECK_INTERVAL_MS)) return;
  useDirectUpdateState.setState({ checking: true, failed: false });
  const version = await fetchDirectVersion();
  useDirectUpdateState.setState({
    checking: false,
    checkedAt: Date.now(),
    failed: version === null,
    latest: version && BUILD_SHA && version !== BUILD_SHA ? version.slice(0, 7) : null,
  });
}

/** Check at start and every time the app comes back to the front. Call once, at the root. */
export function useDirectUpdatePolling(): void {
  useEffect(() => {
    if (!isAndroid || __DEV__) return;
    void checkDirectUpdate();
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") void checkDirectUpdate();
    });
    return () => subscription.remove();
  }, []);
}

/** The short commit of a newer directly installed Android build, or null when this build is the newest. */
export function useDirectLatestVersion(): string | null {
  return useDirectUpdateState((state) => state.latest);
}
