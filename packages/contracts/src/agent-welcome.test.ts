import { describe, expect, it } from "vitest";
import { agentWelcomeMessage } from "./agent-welcome";

describe("agent welcome message", () => {
  it("asks a first question when nothing is known about the person", () => {
    const message = agentWelcomeMessage({ language: "English" });
    expect(message).toContain("AskUserQuestion");
    expect(message).not.toContain("mailbox was read");
  });

  it("reads the mailbox profile back verbatim and asks for corrections", () => {
    const message = agentWelcomeMessage({
      language: "English",
      profile: ["You run Dan Lab and ship Dani-Dex.", "Winnie Wu owes you a waveguide quote."],
    });
    expect(message).toContain("- You run Dan Lab and ship Dani-Dex.");
    expect(message).toContain("- Winnie Wu owes you a waveguide quote.");
    expect(message).toContain("word for word");
    expect(message).toContain("whether anything there is wrong");
    expect(message).toContain("save the correction as a memory");
    expect(message).not.toContain("AskUserQuestion");
  });

  it("ignores blank profile lines", () => {
    const message = agentWelcomeMessage({ language: "English", profile: ["   ", ""] });
    expect(message).not.toContain("mailbox was read");
  });
});
