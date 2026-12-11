import { type AgentSummary, DEFAULT_AGENT_DEFAULTS } from "@openbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { developerInstructions, TOOL_LESS_ROUTE_RULE } from "./developer-instructions";

const agent: AgentSummary = {
  id: "agent-1",
  name: "Tester",
  title: "",
  description: "",
  notifications: false,
  provider: "codex",
  model: "gpt-5.5",
  reasoningEffort: "medium",
  threadId: null,
  workspacePath: "/workspace",
  preview: "",
  updatedAt: null,
  avatarSeed: "agent-1",
  avatarHue: null,
  avatarUrl: null,
};

function instructions(routeCarriesTools: boolean | undefined): string {
  return developerInstructions(agent, "/shared", [], "/automation", DEFAULT_AGENT_DEFAULTS, {
    computerUseInOwnChat: false,
    agentCursorDrawn: true,
    sideThread: false,
    passwordVault: false,
    storedMemoryCount: 0,
    memoriesInTurns: true,
    teammatesInTurns: true,
    sectionTeammates: null,
    homeSkills: [],
    ...(routeCarriesTools === undefined ? {} : { routeCarriesTools }),
  });
}

describe("a route that cannot carry tools", () => {
  const toolLess = instructions(false);

  it("is told nothing that names a tool", () => {
    for (const fragment of ["openbot.", "openbot_", "tool_search", "tool_call", "before the first tool call"]) {
      expect(toolLess).not.toContain(fragment);
    }
  });

  it("says on its face that the route has no tools, so the model answers in prose", () => {
    expect(toolLess).toContain("This route carries no tools");
    expect(toolLess).toContain("Answer in prose only");
  });

  it("keeps the route rule, so the restored tool-less prompt reaches the route with its work rule", () => {
    expect(TOOL_LESS_ROUTE_RULE.length).toBeGreaterThan(20);
    expect(toolLess).toContain(TOOL_LESS_ROUTE_RULE);
  });

  it("keeps the agent's own profile", () => {
    expect(toolLess).toContain("<agent_profile>");
    expect(toolLess).toContain("Tester");
  });
});

describe("a route that carries tools", () => {
  it("gets exactly the instructions it got before this option existed", () => {
    expect(instructions(undefined)).toBe(instructions(true));
    expect(instructions(true)).toContain("openbot.tool_search");
  });
});
