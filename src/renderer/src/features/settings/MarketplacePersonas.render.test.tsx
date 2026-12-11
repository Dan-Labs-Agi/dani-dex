import {
  type PersonaResolutionView,
  type PersonaStartResult,
  type PersonaSummary,
  personaSummary,
  readPersonaCatalog,
} from "@openbot/contracts/ipc";
import { PersonaLibrary } from "@openbot/ui/features/marketplace/MarketplacePersonas";
import type { MarketplacePersonas } from "@openbot/ui/features/marketplace/marketplace-model";
import type { MarketplaceScope } from "@openbot/ui/features/marketplace/marketplace-view";
import { fireEvent, render, screen, waitFor, within } from "@solidjs/testing-library";
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";

// The real catalog that ships with the app. Tool-name validation against BUILTIN_TOOL_CATALOG is asserted in
// src/main/persona-marketplace/persona-catalog.test.ts; here the catalog is only the data the tab renders.
const catalog = JSON.parse(readFileSync("resources/persona-catalog/catalog.json", "utf8")) as {
  personas: { tools: string[] }[];
};
const knownTools = new Set(catalog.personas.flatMap((persona) => persona.tools));
const loaded = readPersonaCatalog(catalog, knownTools);
const personas: PersonaSummary[] = loaded.personas.map(personaSummary);

function scopeWith(resolve: MarketplacePersonas["resolve"], start: MarketplacePersonas["start"]): MarketplaceScope {
  const personasBlock: MarketplacePersonas = {
    items: () => personas,
    problems: () => loaded.problems,
    read: () => {},
    busy: () => false,
    resolve,
    start,
    openAgent: () => {},
  };
  return { model: { personas: personasBlock } } as unknown as MarketplaceScope;
}

function answer(request: string): PersonaResolutionView {
  const recruiter = personas.find((persona) => persona.id === "recruiter");
  if (recruiter && request.includes("recruiter")) {
    return { kind: "matched", persona: recruiter, matchedOn: "recruiter", score: 1 };
  }
  return { kind: "none", request, knownRoles: personas.map((persona) => persona.role) };
}

const started: PersonaStartResult = {
  agentId: "agent-recruiter",
  name: "Nina",
  role: "Recruiter",
  personaId: "recruiter",
  appliedRoute: { provider: "openbot", model: "dani", source: "app-default" },
  tools: ["openbot.web_search"],
  instructionsFile: "agents/nina/INSTRUCTIONS.md",
};

async function ask(text: string): Promise<void> {
  await fireEvent.input(screen.getByRole("searchbox", { name: "Ask for a role" }), { target: { value: text } });
  await fireEvent.click(screen.getByRole("button", { name: "Find" }));
}

it("renders every persona in the shipped catalog with its tools, route and prompt", () => {
  expect(loaded.problems).toEqual([]);
  expect(personas.map((persona) => persona.role)).toEqual(["Recruiter", "Invoice Chaser", "Research Analyst"]);
  render(() => <PersonaLibrary scope={scopeWith(async () => null, async () => null)} />);

  expect(screen.getAllByRole("button", { name: "Start agent" })).toHaveLength(3);
  for (const persona of personas) {
    expect(screen.getByRole("heading", { name: persona.role })).toBeTruthy();
    const card = screen.getByRole("heading", { name: persona.role }).closest("li");
    if (!card) throw new Error(`no card for ${persona.role}`);
    const facts = within(card as HTMLElement);
    expect(facts.getByText("App default")).toBeTruthy();
    for (const tool of persona.tools) expect(facts.getByText(tool)).toBeTruthy();
    // The prompt sits behind the Instructions disclosure, so the card shows exactly what the agent will be told.
    expect(facts.getByText("Instructions")).toBeTruthy();
    const prompt = card.querySelector(".marketplace-persona-prompt");
    expect(prompt?.textContent).toContain(persona.instructions.split("\n")[0] ?? "");
  }
});

it("starts a persona and offers the chat it created", async () => {
  const start = vi.fn(async () => started);
  render(() => <PersonaLibrary scope={scopeWith(async () => null, start)} />);

  await fireEvent.click(screen.getAllByRole("button", { name: "Start agent" })[0] as HTMLElement);
  await waitFor(() => expect(screen.getByText("Nina is ready.")).toBeTruthy());
  expect(start).toHaveBeenCalledWith("recruiter");
  expect(screen.getByRole("button", { name: "Open chat" })).toBeTruthy();
});

it("answers an ask with the matching persona", async () => {
  const resolve = vi.fn(async (request: string) => answer(request));
  render(() => <PersonaLibrary scope={scopeWith(resolve, async () => null)} />);

  await ask("give me the recruiter");
  await waitFor(() => expect(screen.getByText("Matched Recruiter.")).toBeTruthy());
  expect(resolve).toHaveBeenCalledWith("give me the recruiter");
});

it("says plainly that no persona exists, and names the roles that do", async () => {
  const resolve = vi.fn(async (request: string) => answer(request));
  render(() => <PersonaLibrary scope={scopeWith(resolve, async () => null)} />);

  await ask("give me the pastry chef");
  await waitFor(() => expect(screen.getByText('There is no persona for "give me the pastry chef" yet.')).toBeTruthy());
  expect(screen.getByText("The roles that exist now: Recruiter, Invoice Chaser, Research Analyst.")).toBeTruthy();
});
