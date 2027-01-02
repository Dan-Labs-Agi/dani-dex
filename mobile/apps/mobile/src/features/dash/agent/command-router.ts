/**
 * Simple system commands are handled by fixed phrases, never by a model. Matching is exact after
 * removing polite filler, so "lock icon" or "unlock" never match "lock".
 */
export type Command =
  | "lock"
  | "home"
  | "back"
  | "recents"
  | "notifications"
  | "quickSettings"
  | "volumeUp"
  | "volumeDown";

const FILLER = new Set(
  (
    "please pls plz can could would you hey hi dash now the my for me just kindly jaldi zara do de dijiye karo kar " +
    "kardo karna करो कर दो करें दीजिए मेरा"
  ).split(" "),
);

const PHRASES = new Map<string, Command>();
const add = (command: Command, ...texts: string[]) => {
  for (const text of texts) PHRASES.set(text, command);
};
add("lock", "lock phone", "lock screen", "lock", "lock device", "turn off screen", "screen off");
add("lock", "phone lock", "lock it", "फोन लॉक", "लॉक");
add("home", "go home", "home", "home screen", "go to home screen", "go to home", "home jao");
add("home", "home pe jao", "home par jao");
add("back", "go back", "back", "back jao", "peeche jao", "piche jao", "wapas jao");
add("recents", "recents", "recent apps", "show recent apps", "open recents", "open recent apps");
add("notifications", "notifications", "open notifications", "show notifications");
add("quickSettings", "quick settings", "open quick settings");
add("volumeUp", "volume up", "increase volume", "turn up volume", "turn volume up", "louder");
add("volumeUp", "volume badhao", "awaaz badhao", "aawaz badhao", "volume tez");
add("volumeDown", "volume down", "decrease volume", "turn down volume", "turn volume down");
add("volumeDown", "quieter", "volume kam", "awaaz kam", "aawaz kam", "volume dheere");

export function matchCommand(task: string): Command | null {
  const words = task
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((word) => word && !FILLER.has(word));
  return PHRASES.get(words.join(" ")) ?? null;
}
