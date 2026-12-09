import { translateFor } from "@openbot/i18n";
import { describe, expect, it } from "vitest";
import { browserTeachSteps } from "./browser-teach-message";

describe("browserTeachSteps", () => {
  it("lists typing and keys without any typed text", () => {
    const text = browserTeachSteps(translateFor("en"), [
      { kind: "page", host: "crm.example", path: "/guests", title: "Guests" },
      { kind: "click", host: "crm.example", path: "/guests", role: "textbox", name: "Guest name" },
      { kind: "type", host: "crm.example", path: "/guests", role: "textbox", name: "Guest name" },
      { kind: "key", host: "crm.example", path: "/guests", name: "Enter" },
    ]);
    expect(text).toContain("2. Press “Guest name” (textbox)");
    expect(text).toContain("3. Type into “Guest name” (textbox). The text was not recorded");
    expect(text).toContain("4. Press the Enter key");
  });
});
