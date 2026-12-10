import { chmodSync, copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

const AUTH_FILE = "auth.json";

/**
 * Hermes sign-in runs in the shared Hermes home, but the app runs Hermes from its own private home, so the
 * app never saw the sign-in. Bring the shared auth file into the private home when it is newer. The private
 * copy is never copied back, and a missing or unreadable shared file changes nothing.
 */
export function syncSharedHermesAuth(sharedRoot: string, privateHome: string): boolean {
  const from = join(sharedRoot, AUTH_FILE);
  const to = join(privateHome, AUTH_FILE);
  if (from === to || !existsSync(from)) return false;
  try {
    if (existsSync(to) && statSync(to).mtimeMs >= statSync(from).mtimeMs) return false;
    mkdirSync(dirname(to), { recursive: true, mode: 0o700 });
    copyFileSync(from, to);
    chmodSync(to, 0o600);
    return true;
  } catch {
    return false;
  }
}
