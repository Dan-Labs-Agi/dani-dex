import { containsWords, tokens } from "./words";

/**
 * What iOS can tell about a screen: each line of text in its picture, with edges in 0..1000. The
 * checks that Android makes on fields and buttons are made here on that text. Where the text leaves a
 * doubt, the answer is the one that stops Dash or asks the owner.
 */
export interface TextLine {
  text: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const KEY_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm", "azertyuiop", "qsdfghjklm", "qwertzuiop", "yxcvbnm"];
const MIN_KEYS = 5;
/** Lines this close are in one row, and a row of keys is this much higher than its letters. */
const ROW = 12;
const KEY_HEIGHT = 20;

const middleX = (line: TextLine) => (line.left + line.right) / 2;
const middleY = (line: TextLine) => (line.top + line.bottom) / 2;

/** Most of the letters are in `text` in the order of the keys. Text recognition misses some. */
function isKeyRow(text: string): boolean {
  if (text.length < MIN_KEYS) return false;
  return KEY_ROWS.some((row) => {
    let at = 0;
    let found = 0;
    for (const letter of text) {
      const next = row.indexOf(letter, at);
      if (next < 0) continue;
      at = next + 1;
      found += 1;
    }
    return found >= MIN_KEYS && found >= text.length * 0.8;
  });
}

export interface Keyboard {
  top: number;
  /** What the Enter key says, when it says something that is safe to press. */
  enter: "search" | "go" | null;
}

/** The on-screen keyboard, found by its rows of letters. */
export function keyboardOn(lines: readonly TextLine[]): Keyboard | null {
  const low = lines.filter((line) => line.top > 500).sort((a, b) => middleY(a) - middleY(b));
  for (const first of low) {
    const row = low.filter((line) => Math.abs(middleY(line) - middleY(first)) <= ROW);
    const letters = row
      .sort((a, b) => a.left - b.left)
      .map((line) => line.text.toLowerCase().replace(/[^a-z]/g, ""))
      .join("");
    if (!isKeyRow(letters)) continue;
    const top = Math.min(...row.map((line) => line.top)) - KEY_HEIGHT;
    const keys = low.filter((line) => line.top > first.bottom).map((line) => line.text.trim().toLowerCase());
    return { top, enter: keys.includes("search") ? "search" : keys.includes("go") ? "go" : null };
  }
  return null;
}

const SECRET_WORDS = ["password", "passcode", "pass code", "passphrase", "pin", "pin code"];
/** Words around them in the name of a field, but not in "Face ID & Passcode" or "Change Password". */
const FIELD_WORDS = new Set(
  (
    "password passcode pass code passphrase pin enter type create choose set new current old confirm repeat verify " +
    "retype re your the a my account login email user username and or to continue wi fi wifi network router admin " +
    "apple id forgot forgotten show hide required optional again digit 4 6"
  ).split(" "),
);
/** Names of the field in other languages, which iOS can recognise too. */
const FOREIGN =
  /^.{0,16}(contrase(ñ|n)a|mot de passe|passwort|kennwort|senha|palavra-passe|wachtwoord|lösenord|hasło|пароль|şifre|parola|kata sandi|mật khẩu|รหัสผ่าน|密码|密碼|パスワード|パスコード|비밀번호|암호|पासवर्ड|كلمة (المرور|السر)|סיסמה).{0,8}$/iu;
/** Typed characters that the field hides. */
const DOTS = /[•●∙⦁]{3,}|(?:[•●∙⦁]\s){3,}|\*{4,}/u;

function namesSecret(text: string): boolean {
  if (DOTS.test(text) || FOREIGN.test(text.trim())) return true;
  const secret = SECRET_WORDS.some((word) => containsWords(text, word));
  if (!secret) return false;
  const words = tokens(text);
  return words[0] === "enter" || words[0] === "type" || words.every((word) => FIELD_WORDS.has(word));
}

/** A field for a password or PIN may be on the screen. */
export const showsSecretField = (lines: readonly TextLine[]): boolean => lines.some((line) => namesSecret(line.text));

const PAD_X = 10;
const PAD_Y = 6;
const CAPTION_BELOW = 52;
const CAPTION_ASIDE = 40;
const CAPTION_WIDTH = 240;

/**
 * The text at a point, in 0..1000. Without text there, the caption right below it, as under an app
 * icon. Null for an icon without a name, and the owner decides about those.
 */
export function textAt(lines: readonly TextLine[], x: number, y: number): string | null {
  const keyboard = keyboardOn(lines);
  const within = (line: TextLine) =>
    x >= line.left - PAD_X && x <= line.right + PAD_X && y >= line.top - PAD_Y && y <= line.bottom + PAD_Y;
  const nearest = (found: TextLine[]) =>
    found.reduce<TextLine | null>(
      (best, line) => (!best || Math.abs(middleY(line) - y) < Math.abs(middleY(best) - y) ? line : best),
      null,
    )?.text ?? null;
  const here = nearest(lines.filter(within));
  // A send button is an icon beside the text above the keyboard, so nothing else may name it.
  if (here !== null || keyboard) return here;
  return nearest(
    lines.filter(
      (line) =>
        line.top > y &&
        line.top <= y + CAPTION_BELOW &&
        line.right - line.left <= CAPTION_WIDTH &&
        Math.abs(middleX(line) - x) <= CAPTION_ASIDE,
    ),
  );
}
