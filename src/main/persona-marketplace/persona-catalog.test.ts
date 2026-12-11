import { readPersonaCatalog } from "@openbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { PERSONA_KNOWN_TOOLS, personaCatalog } from "./persona-catalog";

const entry = {
  id: "closer",
  role: "Closer",
  summary: "Closes deals.",
  aliases: ["closer"],
  instructions: ["You close deals."],
  tools: ["openbot.web_search"],
  modelRoute: null,
  capabilities: { computerUse: false, memory: true },
  avatarHue: 100,
};

describe("the shipped persona catalog", () => {
  it("loads every persona without a problem", () => {
    const catalog = personaCatalog();
    expect(catalog.problems).toEqual([]);
    expect(catalog.personas.length).toBeGreaterThanOrEqual(3);
    expect(catalog.personas.map((persona) => persona.id)).toEqual(
      expect.arrayContaining(["recruiter", "invoice-chaser", "research-analyst"]),
    );
  });

  it("gives every persona a real tool list and a real prompt", () => {
    for (const persona of personaCatalog().personas) {
      expect(persona.tools.length).toBeGreaterThan(0);
      for (const tool of persona.tools) expect(PERSONA_KNOWN_TOOLS.has(tool)).toBe(true);
      expect(persona.instructions.length).toBeGreaterThan(200);
      expect(persona.aliases.length).toBeGreaterThan(0);
    }
  });

  it("keeps the shipped tools honest against this build's catalog", () => {
    // A persona that names a tool this build does not expose must not load.
    const withUnknown = readPersonaCatalog(
      { version: 1, personas: [{ ...entry, tools: ["openbot.send_email"] }] },
      PERSONA_KNOWN_TOOLS,
    );
    expect(withUnknown.personas).toEqual([]);
    expect(withUnknown.problems).toEqual([{ persona: "closer", problem: "tool-unknown:openbot.send_email" }]);
  });
});

describe("readPersonaCatalog", () => {
  const known = new Set(["openbot.web_search"]);

  it("accepts a complete entry", () => {
    const catalog = readPersonaCatalog({ version: 1, personas: [entry] }, known);
    expect(catalog.problems).toEqual([]);
    expect(catalog.personas[0]?.instructions).toBe("You close deals.");
  });

  it("joins instruction paragraphs with a blank line", () => {
    const catalog = readPersonaCatalog(
      { version: 1, personas: [{ ...entry, instructions: ["One.", "Two."] }] },
      known,
    );
    expect(catalog.personas[0]?.instructions).toBe("One.\n\nTwo.");
  });

  it("rejects a duplicate id, a bad id, and a malformed route", () => {
    const catalog = readPersonaCatalog(
      {
        version: 1,
        personas: [
          entry,
          entry,
          { ...entry, id: "Bad Id" },
          { ...entry, id: "router", modelRoute: { provider: "not-a-provider", model: "x" } },
        ],
      },
      known,
    );
    expect(catalog.personas.map((persona) => persona.id)).toEqual(["closer"]);
    expect(catalog.problems).toEqual([
      { persona: "closer", problem: "duplicate-id" },
      { persona: "Bad Id", problem: "id" },
      { persona: "router", problem: "model-route" },
    ]);
  });

  it("rejects an entry with no instructions or no tools", () => {
    const catalog = readPersonaCatalog(
      {
        version: 1,
        personas: [
          { ...entry, id: "silent", instructions: [] },
          { ...entry, id: "toolless", tools: [] },
        ],
      },
      known,
    );
    expect(catalog.personas).toEqual([]);
    expect(catalog.problems).toEqual([
      { persona: "silent", problem: "instructions" },
      { persona: "toolless", problem: "tools" },
    ]);
  });

  it("refuses a catalog that is not the expected shape", () => {
    expect(readPersonaCatalog({ personas: [] }, known).problems).toEqual([{ persona: "catalog", problem: "shape" }]);
  });
});
