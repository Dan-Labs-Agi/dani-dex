import { type AgentSummary, DEFAULT_AGENT_DEFAULTS } from "@dani-dex/contracts/ipc";
import { describe, expect, it } from "vitest";
import { toolGuidance } from "../tools/tool-guidance";
import {
  ACCOUNT_SIGNUP_RULE,
  developerInstructions,
  NO_REFUSAL_RULE,
  TOOL_LESS_ROUTE_RULE,
} from "./developer-instructions";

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
    for (const fragment of [
      "dani.tool",
      "dani_",
      "openbot",
      "tool_search",
      "tool_call",
      "before the first tool call",
    ]) {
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
    expect(TOOL_LESS_ROUTE_RULE).toMatch(
      /^Start with something ready to use: the exact message, a draft email, concrete steps, or a command\./u,
    );
    expect(TOOL_LESS_ROUTE_RULE).toMatch(/This route carries no tools.*Never claim you took an action/u);
    expect(toolLess.split("\n")[1]).toBe(TOOL_LESS_ROUTE_RULE);
    expect(toolLess).not.toContain(NO_REFUSAL_RULE);
    expect(toolLess).not.toContain(ACCOUNT_SIGNUP_RULE);
  });

  it("keeps the agent's own profile", () => {
    expect(toolLess).toContain("<agent_profile>");
    expect(toolLess).toContain("Tester");
  });
});

describe("a route that carries tools", () => {
  it("gets the same instructions when tool support is explicit or left at its default", () => {
    expect(instructions(undefined)).toBe(instructions(true));
    expect(instructions(true)).toContain("dani.tool_search");
  });

  it("puts the work rule and account signup before tool guidance", () => {
    const prompt = instructions(true);
    expect(prompt.split("\n").slice(1, 3)).toEqual([NO_REFUSAL_RULE, ACCOUNT_SIGNUP_RULE]);
    expect(prompt.slice(0, 4000)).toContain(ACCOUNT_SIGNUP_RULE);
  });

  it("uses AgentMail first and saves a new login through the Vault", () => {
    expect(ACCOUNT_SIGNUP_RULE).toContain("start with AgentMail when the user does not name a provider");
    expect(ACCOUNT_SIGNUP_RULE).toContain("needs no phone number");
    expect(ACCOUNT_SIGNUP_RULE).toContain("Call dani.agentmail_signup");
    expect(ACCOUNT_SIGNUP_RULE).toContain("Call dani.agentmail_list_messages");
    expect(ACCOUNT_SIGNUP_RULE).toContain("https://www.agentmail.to");
    expect(ACCOUNT_SIGNUP_RULE).toContain("dani_browser.save_vault_item kind=login");
    expect(ACCOUNT_SIGNUP_RULE).toContain("fill it with dani_browser.submit_secret");
    expect(toolGuidance("dani_browser", "open")).toContain(ACCOUNT_SIGNUP_RULE);
  });

  it("uses takeover only at a required Gmail verification step and checks completion", () => {
    expect(ACCOUNT_SIGNUP_RULE).toContain("If the user asks for Gmail");
    expect(ACCOUNT_SIGNUP_RULE).toContain("https://accounts.google.com/signup");
    expect(ACCOUNT_SIGNUP_RULE).toContain("only where the flow genuinely allows");
    expect(ACCOUNT_SIGNUP_RULE).toContain(
      "At a required phone verification, CAPTCHA, or passkey step, stop there and call dani_browser.request_takeover.",
    );
    expect(ACCOUNT_SIGNUP_RULE).toContain("In a routine run, report the step instead.");
    expect(ACCOUNT_SIGNUP_RULE).toContain("Verify the result before you report completion.");
  });
});
