import { createSignal } from "solid-js";
import { appPort } from "../../app-port";

const [keychainFallbackNotice, setKeychainFallbackNotice] = createSignal<string | null>(null);
let watching = false;

/**
 * The line the main process sends when the system keychain did not answer and it fell back to its own key file. It is
 * held for this launch only: it describes this launch's keychain, so carrying it into another one would be a lie.
 */
export function watchKeychainFallback(): void {
  if (watching) return;
  watching = true;
  appPort().onKeychainFallbackNotice((notice) => setKeychainFallbackNotice(notice.message));
}

export { keychainFallbackNotice };

export function dismissKeychainFallback(): void {
  setKeychainFallbackNotice(null);
}
