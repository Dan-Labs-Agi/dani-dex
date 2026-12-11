import { describe, expect, it } from "vitest";
import {
  buildGmailProfile,
  composeFirstMessage,
  MAILBOX_LIMITS,
  parseMailboxFacts,
  parseProfileLines,
  profileIsUsable,
} from "./gmail-profile";

const MESSAGES = [
  { index: 1, id: "18f2a" },
  { index: 2, id: "19ab3" },
  { index: 3, id: "1a2b3" },
];

describe("mailbox facts", () => {
  it("keeps facts whose evidence exists in the digest", () => {
    const answer = [
      "- identity | Somdipto runs Dan Lab and is shipping Dani-Dex | m1",
      "- person | Rajarshi handles the Dani-mobile extraction | m2,m3",
    ].join("\n");
    const { facts, dropped } = parseMailboxFacts(answer, MESSAGES.length);
    expect(facts).toEqual([
      { kind: "identity", text: "Somdipto runs Dan Lab and is shipping Dani-Dex", evidence: [1] },
      { kind: "person", text: "Rajarshi handles the Dani-mobile extraction", evidence: [2, 3] },
    ]);
    expect(dropped).toHaveLength(0);
  });

  it("drops a fact that cites a message the digest does not have", () => {
    const { facts, dropped } = parseMailboxFacts("- work | Shipping build five tonight | m99", MESSAGES.length);
    expect(facts).toHaveLength(0);
    expect(dropped).toHaveLength(1);
  });

  it("drops credentials, links and duplicates", () => {
    const answer = [
      "- identity | password is hunter2 for the admin panel | m1",
      "- work | Read the plan at https://example.com/plan | m1",
      "- chasing | Winnie Wu owes a waveguide quote | m2",
      "- chasing | Winnie Wu owes a waveguide quote | m3",
      "- not a fact line",
    ].join("\n");
    const { facts, dropped } = parseMailboxFacts(answer, MESSAGES.length);
    expect(facts.map((fact) => fact.text)).toEqual(["Winnie Wu owes a waveguide quote"]);
    expect(dropped).toHaveLength(4);
  });

  it("returns nothing for NONE and caps the count", () => {
    expect(parseMailboxFacts("NONE", 3).facts).toHaveLength(0);
    const many = Array.from(
      { length: MAILBOX_LIMITS.facts + 5 },
      (_unused, index) => `- work | Fact number ${index} about the work in flight | m1`,
    ).join("\n");
    expect(parseMailboxFacts(many, 3).facts).toHaveLength(MAILBOX_LIMITS.facts);
  });
});

describe("profile lines", () => {
  it("keeps only lines that name real facts", () => {
    const answer = [
      "- You run Dan Lab and are shipping Dani-Dex tonight. [f1]",
      "- Someone you have never met is your cofounder. [f9]",
      "- Rajarshi is deep in the Dani-mobile work. [f2,f3]",
      "- A line with no reference at all.",
    ].join("\n");
    const { lines, dropped } = parseProfileLines(answer, 3);
    expect(lines).toEqual([
      { text: "You run Dan Lab and are shipping Dani-Dex tonight.", facts: [1] },
      { text: "Rajarshi is deep in the Dani-mobile work.", facts: [2, 3] },
    ]);
    expect(dropped).toHaveLength(2);
  });

  it("caps the profile at four lines", () => {
    const answer = Array.from({ length: 9 }, (_unused, index) => `- Line number ${index} about your work. [f1]`).join("\n");
    expect(parseProfileLines(answer, 1).lines).toHaveLength(MAILBOX_LIMITS.profileLines);
  });
});

describe("first message", () => {
  it("says only what the kept lines say", () => {
    const message = composeFirstMessage(
      [
        { text: "You run Dan Lab.", facts: [1] },
        { text: "Winnie Wu owes you a waveguide quote.", facts: [2] },
      ],
      "Som",
    );
    expect(message.startsWith("Hi Som.")).toBe(true);
    expect(message).toContain("- You run Dan Lab.");
    expect(message).toContain("- Winnie Wu owes you a waveguide quote.");
    expect(message).toContain("Anything wrong in there?");
    expect(message).not.toContain("Rajarshi");
  });

  it("is empty when no line survived", () => {
    expect(composeFirstMessage([], "Som")).toBe("");
  });
});

describe("draft", () => {
  it("carries the message id behind every digest number", () => {
    const draft = buildGmailProfile(
      "- identity | Somdipto runs Dan Lab | m1\n- work | Build five ships tonight | m2",
      "- You run Dan Lab. [f1]\n- Build five ships tonight. [f2]",
      MESSAGES,
      "Som",
    );
    expect(draft?.profile.evidence).toEqual({ 1: "18f2a", 2: "19ab3", 3: "1a2b3" });
    expect(profileIsUsable(draft?.profile ?? { lines: [], facts: [] })).toBe(true);
  });

  it("reports no usable profile when every line was rejected", () => {
    const draft = buildGmailProfile("- identity | Somdipto runs Dan Lab | m1", "- Invented line. [f7]", MESSAGES);
    expect(draft?.profile.lines).toHaveLength(0);
    expect(draft?.profile.firstMessage).toBe("");
    expect(profileIsUsable(draft?.profile ?? { lines: [], facts: [] })).toBe(false);
  });
});
