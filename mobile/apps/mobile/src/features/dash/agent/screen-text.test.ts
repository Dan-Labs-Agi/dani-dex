import { describe, expect, it } from "vitest";
import { checkAction } from "./safety-policy";
import { screenInfo } from "./screen-info";
import { keyboardOn, showsSecretField, type TextLine, textAt } from "./screen-text";

const line = (text: string, left: number, top: number, right = left + 200, bottom = top + 20): TextLine => ({
  text,
  left,
  top,
  right,
  bottom,
});
const keyboard = (enter: string) => [
  line("QWERTYUIOP", 20, 680, 980),
  ...[..."ASDFGHJKL"].map((key, i) => line(key, 50 + i * 100, 740, 80 + i * 100)),
  line("ZXCVBNM", 150, 800, 850),
  line("space", 400, 860),
  line(enter, 800, 860),
];

describe("text of an iOS screen", () => {
  it("finds the keyboard and what its Enter key does", () => {
    expect(keyboardOn(keyboard("search"))).toEqual({ top: 660, enter: "search" });
    expect(keyboardOn(keyboard("send"))?.enter).toBeNull();
    expect(keyboardOn([line("We were ready to go", 20, 700), line("Settings", 20, 800)])).toBeNull();
  });

  it("takes any sign of a password field as one", () => {
    for (const text of [
      "Password",
      "Enter Passcode",
      "Forgot password?",
      "Enter the password for “Home”",
      "••••••",
      "● ● ● ●",
      "Contraseña",
      "パスワード",
      "Enter your PIN",
    ])
      expect(showsSecretField([line(text, 100, 300)]), text).toBe(true);
    for (const text of ["Face ID & Passcode", "Passwords", "Pinned", "Wi-Fi", "Change Password"])
      expect(showsSecretField([line(text, 100, 300)]), text).toBe(false);
  });

  it("names an app icon by its caption, but not a send button by the message beside it", () => {
    const icon = line("Photos", 100, 300, 190);
    expect(textAt([icon], 145, 265)).toBe("Photos");
    expect(textAt([icon], 145, 310)).toBe("Photos");
    expect(textAt([icon], 500, 300)).toBeNull();
    const chat = [line("See you at 8", 150, 620, 400), ...keyboard("return")];
    expect(textAt(chat, 930, 630)).toBeNull();
    expect(textAt([line("Liked by many people in your area", 100, 300, 700)], 300, 270)).toBeNull();
  });
});

describe("checks on a screen that is only text", () => {
  const screen = (searches = false, texts = ["Chats"]) => screenInfo("ios.unknown", texts, { textOnly: { searches } });
  const tap = { type: "click", x: 900, y: 600 } as const;

  it("asks before it taps an icon without a name or presses an unknown Enter key", () => {
    expect(checkAction(tap, screen(), null, "Open the menu").kind).toBe("confirm");
    expect(checkAction({ type: "enter" }, screen(), null, "").kind).toBe("confirm");
    expect(checkAction({ type: "enter" }, screen(true), null, "").kind).toBe("allow");
    expect(checkAction(tap, screen(), "Chats", "").kind).toBe("allow");
    expect(checkAction(tap, screenInfo("com.app", ["Chats"]), null, "Open the menu").kind).toBe("allow");
  });

  it("knows payment apps by their names and words", () => {
    expect(checkAction(tap, screen(), "Google Pay", "").kind).toBe("deny");
    expect(checkAction(tap, screen(false, ["Double Click to Pay"]), "Cancel", "").kind).toBe("deny");
  });

  it("says that it can't type other scripts or several lines", () => {
    expect(checkAction({ type: "inputText", text: "It’s fine" }, screen(), null, "").kind).toBe("allow");
    expect(checkAction({ type: "inputText", text: "नमस्ते" }, screen(), null, "").kind).toBe("deny");
    expect(checkAction({ type: "inputText", text: "a\nb" }, screen(), null, "").kind).toBe("deny");
  });
});
