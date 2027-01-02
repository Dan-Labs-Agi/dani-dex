/** What kind of thing a tap lands on, read from the phone and never from a model. */
export type Place =
  | "button"
  /** An app icon on the home screen, or a tab. Tapping it only opens something. */
  | "opener"
  /** A text field. Tapping it only moves the cursor. */
  | "field";

/** What the safety checks know about the current screen. Never built from a model's output. */
export interface ScreenInfo {
  /** Foreground app, or null when it could not be read (treated as unsure). */
  pkg: string | null;
  /** Visible text and content descriptions, bounded. */
  texts: readonly string[];
  /** The focused input is a password or numeric-password field. */
  focusedSecret: boolean;
  /** Any password or numeric-password field is on screen. */
  secretVisible: boolean;
  locked: boolean;
  /** False when the tree could not be read at all (fail closed). */
  readable: boolean;
  /**
   * iOS: the screen is only known from the text in its picture. An icon without text has no name, and
   * the app in front is not known, so more needs the owner's OK. `searches`: the keyboard's Enter key
   * says that it searches.
   */
  textOnly?: { searches: boolean };
}

export function screenInfo(
  pkg: string | null,
  texts: readonly string[],
  extra: Partial<Omit<ScreenInfo, "pkg" | "texts">> = {},
): ScreenInfo {
  const focusedSecret = extra.focusedSecret ?? false;
  return { pkg, texts, locked: false, readable: true, secretVisible: focusedSecret, ...extra, focusedSecret };
}

export const UNREADABLE: ScreenInfo = screenInfo(null, [], { readable: false });

export const joinedText = (screen: ScreenInfo) => screen.texts.join("\n");
