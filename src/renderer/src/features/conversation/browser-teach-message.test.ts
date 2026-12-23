import type { BrowserTeachStep } from "@dani-dex/contracts/ipc";
import { translateFor } from "@dani-dex/i18n";
import { describe, expect, it } from "vitest";
import { browserTeachSteps } from "./browser-teach-message";

const t = translateFor("en");

describe("browserTeachSteps", () => {
  it("lists typing and keys without any typed text", () => {
    const text = browserTeachSteps(t, [
      { kind: "page", host: "crm.example", path: "/guests", title: "Guests" },
      { kind: "click", host: "crm.example", path: "/guests", role: "textbox", name: "Guest name" },
      { kind: "type", host: "crm.example", path: "/guests", role: "textbox", name: "Guest name" },
      { kind: "key", host: "crm.example", path: "/guests", name: "Enter" },
    ]);
    expect(text).toContain("2. Press “Guest name” (textbox)");
    expect(text).toContain("3. Type into “Guest name” (textbox). The text was not recorded");
    expect(text).toContain("4. Press the Enter key");
  });

  it("numbers the steps in the order the person did them, with the page each one happened on", () => {
    const steps: BrowserTeachStep[] = [
      { kind: "page", host: "mail.example.com", path: "/inbox", title: "Inbox" },
      { kind: "click", host: "mail.example.com", path: "/inbox", role: "button", name: "Compose" },
      { kind: "click", host: "mail.example.com", path: "/compose", role: "button" },
    ];

    expect(browserTeachSteps(t, steps).split("\n")).toEqual([
      "The recording has no typed text: ask me for each value that I typed.",
      "1. Open `mail.example.com/inbox` (“Inbox”)",
      "2. Press “Compose” (button)",
      "3. Press a control (button) on `mail.example.com/compose`",
    ]);
  });

  it("opens with the promise that no typed text was captured", () => {
    expect(browserTeachSteps(t, []).split("\n")).toEqual([
      "The recording has no typed text: ask me for each value that I typed.",
    ]);
  });

  it("gives every step a line of its own, so no step can drop out of the file", () => {
    const steps = Array.from({ length: 5 }, (_, index) => ({ kind: "page" as const, host: "h", path: `/${index}` }));
    const lines = browserTeachSteps(t, steps).split("\n");

    expect(lines).toHaveLength(steps.length + 1);
    expect(lines.filter((line) => line.length === 0)).toEqual([]);
  });
});
