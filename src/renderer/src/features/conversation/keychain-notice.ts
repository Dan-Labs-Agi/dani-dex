import { createSignal } from "solid-js";
import { appPort } from "../../app-port";

const [keychainFallbackNotice, setKeychainFallbackNotice] = createSignal<string | null>(null);
let asked = false;

/**
 * Ask the main process whether the system keychain answered for this launch, and hold the sentence when it did not.
 * Reading the answer when the composer mounts has no ordering to get wrong, unlike waiting for an event that may be
 * sent before the page can listen. It is held for this launch only: it describes this launch's keychain.
 */
export async function readKeychainFallback(): Promise<void> {
  if (asked) return;
  asked = true;
  try {
    const info = await appPort().getAppInfo();
    if (info.keychainFallback) setKeychainFallbackNotice(info.keychainFallback);
  } catch {
    // The app works without the notice; a failed read is not worth surfacing.
  }
}

export { keychainFallbackNotice };

export function dismissKeychainFallback(): void {
  setKeychainFallbackNotice(null);
}
