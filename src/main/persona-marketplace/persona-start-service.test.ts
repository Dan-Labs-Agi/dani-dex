import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentSummary, UpdateAgentInput } from "@openbot/contracts/ipc";
import { Effect } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { type PersonaStartAgents, PersonaStartFailed, startPersonaAgent } from "./persona-start-service";

const created: UpdateAgentInput[] = [];
const deleted: string[] = [];
let workspace = "";

function agentsFor(options: { workspacePath: () => string }): PersonaStartAgents {
  const summary = (overrides: Partial<AgentSummary> = {}) =>
    ({
      id: "agent-persona-1",
      name: "Recruiter",
      title: "Recruiter",
      description: "Finds and screens candidates.",
      workspacePath: options.workspacePath(),
      provider: "dani",
      model: "dani-free-auto",
      ...overrides,
    }) as unknown as AgentSummary;
  return {
    createAgentProfile: (input) =>
      Effect.succeed(
        summary({
          name: input.name,
          title: input.title ?? input.name,
          description: input.description,
        }),
      ),
    updateAgent: (input) => {
      created.push(input);
      return Effect.succeed(summary());
    },
    deleteAgent: (agentId) => {
      deleted.push(agentId);
      return Effect.void;
    },
  };
}

afterEach(async () => {
  created.length = 0;
  deleted.length = 0;
  if (workspace) await rm(workspace, { recursive: true, force: true });
  workspace = "";
});

describe("startPersonaAgent", () => {
  it("writes the persona's instructions and applies its capability toggles", async () => {
    workspace = await mkdtemp(join(tmpdir(), "persona-"));
    const result = await startPersonaAgent(agentsFor({ workspacePath: () => workspace }), "recruiter");

    expect(result.personaId).toBe("recruiter");
    expect(result.name).toBe("Recruiter");
    expect(result.appliedRoute).toEqual({ provider: "dani", model: "dani-free-auto", source: "app-default" });
    expect(result.tools).toContain("openbot.web_search");

    const instructions = await readFile(join(workspace, "AGENTS.md"), "utf8");
    expect(instructions).toContain("You are the Recruiter");
    expect(created).toContainEqual({ agentId: "agent-persona-1", computerUse: false, memory: true });
    expect(deleted).toEqual([]);
  });

  it("keeps the existing workspace notes below the persona instructions", async () => {
    workspace = await mkdtemp(join(tmpdir(), "persona-"));
    await writeFile(join(workspace, "AGENTS.md"), "Repo notes stay here.\n", "utf8");
    await startPersonaAgent(agentsFor({ workspacePath: () => workspace }), "research-analyst");
    const instructions = await readFile(join(workspace, "AGENTS.md"), "utf8");
    expect(instructions.startsWith("You are the Research Analyst")).toBe(true);
    expect(instructions).toContain("## Workspace notes\n\nRepo notes stay here.");
  });

  it("refuses a persona that does not exist", async () => {
    await expect(
      startPersonaAgent(agentsFor({ workspacePath: () => "/tmp" }), "astronaut"),
    ).rejects.toBeInstanceOf(PersonaStartFailed);
    await expect(
      startPersonaAgent(agentsFor({ workspacePath: () => "/tmp" }), "astronaut"),
    ).rejects.toMatchObject({ reason: "unknown-persona" });
  });

  it("removes the half-built agent when its instructions cannot be written", async () => {
    const missing = join(tmpdir(), "persona-does-not-exist", "workspace");
    await expect(
      startPersonaAgent(agentsFor({ workspacePath: () => missing }), "recruiter"),
    ).rejects.toMatchObject({ reason: "instructions" });
    expect(deleted).toEqual(["agent-persona-1"]);
  });
});
