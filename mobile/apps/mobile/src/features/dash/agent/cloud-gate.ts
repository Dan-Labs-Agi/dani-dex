import { paymentReason } from "./payment-guard";
import { PAYMENT_SCREEN_PHRASES, SECRET_SCREEN_PHRASES } from "./safety-lists";
import { joinedText, type ScreenInfo } from "./screen-info";
import { containsSecret, shownOnScreen } from "./secrets";
import { firstMatch } from "./words";

/** The single door any cloud call must pass through. Every error or doubt answers "local only". */
export type Sensitivity = "sensitive" | "notSensitive" | "unsure";
export type Route = "cloudOk" | "localOnly";

/** A busy app takes a few hundred milliseconds to read. */
export const CHECK_TIMEOUT_MS = 800;
export const SENSITIVE_STEP = "[sensitive step, local only]";
/** After a vault fill, no frame may leave the phone for this long. */
export const VAULT_HOLD_MS = 2000;

/** Classifies a screen from locally read data only. */
export function sensitivity(screen: ScreenInfo): Sensitivity {
  if (!screen.readable || screen.pkg === null) return "unsure";
  if (screen.locked || screen.secretVisible) return "sensitive";
  if (paymentReason(screen) !== null) return "sensitive";
  const text = joinedText(screen);
  if (firstMatch(text, SECRET_SCREEN_PHRASES) !== null || shownOnScreen(text)) return "sensitive";
  return "notSensitive";
}

/** Tells a private screen from one that just couldn't be checked, which is worth another try. */
export async function judge(
  now: number,
  lastVaultFill: number | null,
  read: () => Promise<ScreenInfo>,
): Promise<Sensitivity> {
  if (lastVaultFill !== null && now - lastVaultFill < VAULT_HOLD_MS) return "sensitive";
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const screen = await Promise.race([
      read(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), CHECK_TIMEOUT_MS);
      }),
    ]);
    return screen ? sensitivity(screen) : "unsure";
  } catch {
    return "unsure";
  } finally {
    clearTimeout(timer);
  }
}

/** Fails closed: a slow, throwing or unsure check, or a recent vault fill, means local only. */
export async function route(
  now: number,
  lastVaultFill: number | null,
  read: () => Promise<ScreenInfo>,
): Promise<Route> {
  return (await judge(now, lastVaultFill, read)) === "notSensitive" ? "cloudOk" : "localOnly";
}

/** History as it may be sent to the cloud: sensitive steps replaced by a fixed marker. */
export const redact = (history: readonly string[], sensitiveSteps: ReadonlySet<number>): string[] =>
  history.map((step, i) => (sensitiveSteps.has(i) ? SENSITIVE_STEP : step));

/** May this transcript go to a cloud model? No if it holds a secret pattern or a known vault value. */
export const allowText = (text: string, vaultValues: readonly string[] = []): boolean =>
  !containsSecret(text, vaultValues) && firstMatch(text, PAYMENT_SCREEN_PHRASES) === null;
