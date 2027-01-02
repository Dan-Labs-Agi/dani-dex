import { type Action, isTerminal } from "./actions";
import { opensPayments, paymentReason } from "./payment-guard";
import { mentionsPlaceholder, wholePlaceholder } from "./placeholders";
import { classifyRisk } from "./risk-classifier";
import type { Place, ScreenInfo } from "./screen-info";
import { containsSecret } from "./secrets";
import { typeable } from "./typeable";

export type Verdict =
  | { kind: "allow" }
  /** Ask the user first; act only on an explicit yes. */
  | { kind: "confirm"; reason: string }
  /** Refuse this action. `handOff` = stop the task and let the user finish by hand. */
  | { kind: "deny"; reason: string; handOff: boolean };

const ALLOW: Verdict = { kind: "allow" };
const deny = (reason: string, handOff = false): Verdict => ({ kind: "deny", reason, handOff });

function inRange(action: Action): boolean {
  const values =
    "x" in action ? [action.x, action.y] : "x1" in action ? [action.x1, action.y1, action.x2, action.y2] : [];
  return values.every((value) => value >= 0 && value <= 1000);
}

function describe(action: Action, label: string | null, word: string): string {
  const what = action.type === "enter" ? "press Enter" : "tap";
  const target = label?.trim().slice(0, 60);
  return target ? `Dash wants to ${what} "${target}".` : `Dash wants to ${what} something that looks like "${word}".`;
}

function unnamed(action: Action, summary: string): string {
  const what = action.type === "enter" ? "press Enter" : "tap an icon without a name";
  const why = summary.trim().slice(0, 80);
  return why ? `Dash wants to ${what}: "${why}".` : `Dash wants to ${what}.`;
}

/**
 * The one gate between a model's action and the device. The model's output is untrusted; every
 * decision here comes from the action's shape and the locally read screen.
 *
 * `label` is the text of the element under a tap, `place` what that element is, both read on the
 * phone. `summary` is the model's one-line summary for this step.
 */
export function checkAction(
  action: Action,
  screen: ScreenInfo,
  label: string | null,
  summary: string,
  place: Place = "button",
): Verdict {
  if (isTerminal(action)) return ALLOW;
  if (screen.locked) return deny("The phone is locked");
  if (!inRange(action)) return deny("Coordinates outside the screen");
  // Leaving a screen is always allowed, even a payment screen: it can only reduce risk.
  if (action.type === "back" || action.type === "home" || action.type === "wait") return ALLOW;
  // Fail closed: without the screen's text there is no way to rule out a payment or a secret.
  if (!screen.readable) return deny("Can't read this screen safely");
  const payment = paymentReason(screen);
  if (payment !== null) return deny(`Finish this payment yourself: ${payment}`, true);
  if (action.type === "inputText") {
    // Vault fills carry their own checks (app binding, unlock, field) where they are filled.
    if (wholePlaceholder(action.text) !== null) return ALLOW;
    if (mentionsPlaceholder(action.text)) return deny("A vault placeholder must be typed on its own");
    if (containsSecret(action.text)) return deny("Won't type something that looks like a secret; use the vault");
    if (screen.focusedSecret) return deny("Won't type into a password or PIN field");
    if (screen.textOnly && typeable(action.text) === null)
      return deny("This phone can only type English letters, digits and symbols, on one line");
    return ALLOW;
  }
  const tap = action.type === "click" || action.type === "doubleTap" || action.type === "longPress";
  if (!tap && action.type !== "enter") return ALLOW; // drag, scroll
  if (screen.textOnly && label !== null && opensPayments(label))
    return deny("Payment apps are for the owner to use", true);
  const risk = classifyRisk(label, summary, place);
  if (risk.level === "payment") return deny(`Payments are yours to finish ("${risk.word}")`, true);
  if (risk.level === "confirm") return { kind: "confirm", reason: describe(action, label, risk.word) };
  // Android knows the name of an icon and what Enter does. Here an unnamed icon can be Send.
  if (screen.textOnly && !label?.trim() && !(action.type === "enter" && screen.textOnly.searches))
    return { kind: "confirm", reason: unnamed(action, summary) };
  return ALLOW;
}
