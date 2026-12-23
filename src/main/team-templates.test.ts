// @vitest-environment node

import {
  inferNameFromEmail,
  inferOrganizationFromEmail,
  onboardingSuggestedName,
} from "@dani-dex/contracts/google-profile";
import { INPUT_LIMITS } from "@dani-dex/contracts/input-limits";
import {
  DEFAULT_STARTER_TEAM_ID,
  personalizeTeamTemplate,
  STARTER_TEAMS,
  starterTeamById,
  TEAM_SHARED_RULES,
  teamInstallPlan,
  teamTemplateProblem,
} from "@dani-dex/contracts/team-templates";
import { describe, expect, it } from "vitest";

describe("starter teams", () => {
  it("are all valid with Chief as the head", () => {
    for (const team of STARTER_TEAMS) {
      expect(teamTemplateProblem(team)).toBeNull();
      expect(team.members[0]?.name).toBe("Chief");
    }
  });

  it("install the head first and give every member the shared rules", () => {
    for (const team of STARTER_TEAMS) {
      const plan = teamInstallPlan(team);
      expect(plan).toHaveLength(team.members.length);
      expect(plan[0]?.name).toBe("Chief");
      for (const profile of plan) {
        expect(profile.description.length).toBeLessThanOrEqual(INPUT_LIMITS.agentDescription);
        for (const rule of TEAM_SHARED_RULES) expect(profile.description).toContain(rule);
      }
      expect(plan[1]?.description).toContain("Chief routes work");
    }
  });

  it("rejects a bad size, duplicate name and a missing head", () => {
    const [team] = STARTER_TEAMS;
    if (!team) throw new Error("no team");
    expect(teamTemplateProblem({ ...team, members: team.members.slice(0, 1) })).toEqual({ kind: "size", count: 1 });
    const [head, second] = team.members;
    if (!head || !second) throw new Error("need members");
    expect(teamTemplateProblem({ ...team, members: [head, { ...second, name: "chief" }] })).toEqual({
      kind: "duplicateName",
      name: "chief",
    });
    expect(teamTemplateProblem({ ...team, members: [second, head] })).toEqual({ kind: "head" });
  });

  it("defaults to business-crew and personalizes member instructions with Gmail business context", () => {
    const team = starterTeamById(null);
    expect(team.id).toBe(DEFAULT_STARTER_TEAM_ID);
    expect(team.members.map((member) => member.name)).toEqual(["Chief", "Growth", "Sales", "Ops"]);
    const personalized = personalizeTeamTemplate(team, {
      userName: "Alex Rivera",
      organizationDomain: "acme.io",
    });
    expect(teamTemplateProblem(personalized)).toBeNull();
    const plan = teamInstallPlan(personalized);
    expect(plan[0]?.description).toContain("You work directly for Alex Rivera at acme.io.");
    expect(plan[1]?.description).toContain("You work directly for Alex Rivera at acme.io.");
  });

  it("ignores synthetic dev fallback names and reserved example domains during onboarding", () => {
    expect(inferOrganizationFromEmail("dani-dex-dev-host@example.com", "example.com")).toBeNull();
    expect(inferNameFromEmail("dani-dex-dev-host@example.com")).toBeNull();
    expect(
      onboardingSuggestedName({
        email: "dani-dex-dev-host@example.com",
        name: "DaniDex Dev Host",
      }),
    ).toBe("");
    expect(
      onboardingSuggestedName({
        email: "alex@acme.io",
        name: "Alex Rivera",
      }),
    ).toBe("Alex Rivera");
    expect(inferOrganizationFromEmail("alex@acme.io", null)).toBe("acme.io");
  });
});
