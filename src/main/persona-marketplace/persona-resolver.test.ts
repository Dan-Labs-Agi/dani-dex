import { describe, expect, it } from "vitest";
import { resolvePersona } from "./persona-resolver";

const personas = [
  {
    id: "recruiter",
    role: "Recruiter",
    aliases: ["hiring", "talent", "sourcing", "find candidates"],
  },
  {
    id: "invoice-chaser",
    role: "Invoice Chaser",
    aliases: ["chase invoices", "chase unpaid invoices", "receivables", "collections"],
  },
  {
    id: "research-analyst",
    role: "Research Analyst",
    aliases: ["researcher", "market research", "competitive research", "write a brief"],
  },
];

describe("resolvePersona", () => {
  it.each([
    ["give me the recruiter", "recruiter"],
    ["Recruiter", "recruiter"],
    ["I need someone to chase invoices", "invoice-chaser"],
    ["who can chase unpaid invoices", "invoice-chaser"],
    ["get me the receivables person", "invoice-chaser"],
    ["start the researcher", "research-analyst"],
    ["I need someone for market research", "research-analyst"],
    ["pull up the research analyst", "research-analyst"],
    ["  Give   me the   INVOICE CHASER. ", "invoice-chaser"],
  ])("resolves %s", (request, id) => {
    const resolution = resolvePersona(request, personas);
    expect(resolution.kind).toBe("matched");
    if (resolution.kind !== "matched") return;
    expect(resolution.persona.id).toBe(id);
    expect(resolution.matchedOn).not.toBe("");
  });

  it("says nothing matches instead of inventing a persona", () => {
    for (const request of ["give me a lawyer", "I need an accountant", "get me the pilot", "asdfgh", ""]) {
      expect(resolvePersona(request, personas).kind).toBe("none");
    }
  });

  it("does not match on a single shared word", () => {
    expect(resolvePersona("find me a job", personas).kind).toBe("none");
  });

  it("reports two personas that a request fits equally well", () => {
    const twins = [
      { id: "designer-brand", role: "Brand Designer", aliases: ["designer"] },
      { id: "designer-product", role: "Product Designer", aliases: ["designer"] },
    ];
    const resolution = resolvePersona("give me a designer", twins);
    expect(resolution.kind).toBe("ambiguous");
    if (resolution.kind !== "ambiguous") return;
    expect(resolution.candidates.map((persona) => persona.id).sort()).toEqual(["designer-brand", "designer-product"]);
  });

  it("prefers an exact role over a shared word", () => {
    const resolution = resolvePersona("give me the recruiter", personas);
    expect(resolution.kind).toBe("matched");
    if (resolution.kind !== "matched") return;
    expect(resolution.matchedOn).toBe("id:recruiter");
  });
});
