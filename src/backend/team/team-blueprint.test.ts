// @vitest-environment node

import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { TeamBlueprint } from "@dani-dex/contracts/team-blueprint";
import { STARTER_TEAMS } from "@dani-dex/contracts/team-templates";
import { afterEach, describe, expect, it } from "vitest";
import { fillInputs, installTeam, roomRules, type TeamInstallPort, validateTeamBlueprint } from "./team-blueprint";
import { setTeamSkillInstaller, teamBlueprintsTool } from "./team-blueprint-tool";
import { TEAM_BLUEPRINTS } from "./team-blueprints";

const ROOT = resolve(import.meta.dirname, "../../../marketplace");
const CATALOG = join(ROOT, "production-catalog");

function catalogSkills(dir: string = CATALOG): Set<string> {
  const slugs = new Set<string>();
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === "references" || entry.name === "scripts") continue;
    const path = join(dir, entry.name);
    if (readdirSync(path).includes("SKILL.md")) slugs.add(entry.name);
    for (const slug of catalogSkills(path)) slugs.add(slug);
  }
  return slugs;
}

const skills = catalogSkills();

/** A test fixture, not a shipped team. */
const fixture = (): TeamBlueprint => ({
  schemaVersion: 1,
  id: "fixture-crew",
  version: "1.0.0",
  name: "Fixture crew",
  tagline: "A fixture.",
  tags: ["test"],
  agents: [
    {
      key: "lead",
      name: "Lead",
      title: "Routes work",
      prompt: "Route work for {{niche}}.",
      avatarSeed: "chief",
      avatarHue: 245,
      skills: ["project-plan"],
      access: "workspace",
      computerUse: false,
    },
    {
      key: "doer",
      name: "Doer",
      title: "Does work",
      prompt: "Do the work.",
      avatarSeed: "builder",
      avatarHue: 55,
      skills: ["outreach-draft"],
      access: "workspace",
      computerUse: false,
    },
  ],
  channel: { name: "Fixture room", instructions: "Post work here.", lead: "lead", isolated: false },
  handoffs: [
    {
      from: "lead",
      to: "doer",
      trigger: "a task is ready",
      artifact: "a message with the brief",
      doneWhen: "the draft is posted",
    },
  ],
  guardrails: ["Sending anything as the user."],
  inputs: [{ key: "niche", label: "Niche", example: "pet shops" }],
  firstBrief: "Start with {{niche}}.",
  provenance: { source: "test", proven: "fixture only" },
});

describe("catalog skills", () => {
  it("finds the real launch catalog", () => {
    expect(skills.has("outreach-draft")).toBe(true);
    expect(skills.size).toBeGreaterThan(50);
  });
});

describe("validateTeamBlueprint", () => {
  it("accepts a complete blueprint", () => {
    expect(validateTeamBlueprint(fixture(), skills).errors).toEqual([]);

    const withSchedule = (schedule: object) => {
      const team = structuredClone(fixture());
      const [lead, ...rest] = team.agents;
      if (!lead) throw new Error("The fixture lost its first agent.");
      return { ...team, agents: [{ ...lead, schedule }, ...rest] };
    };
    const scheduleErrors = (schedule: object): string =>
      validateTeamBlueprint(withSchedule(schedule), skills).errors.join("\n");

    expect(scheduleErrors({ cadence: "weekdays", at: "08:30", task: "Post the overnight numbers." })).toBe("");
    expect(scheduleErrors({ cadence: "hourly", task: "Check the inbox and report anything urgent." })).toBe("");
    expect(scheduleErrors({ cadence: "daily", at: "09:00", task: "" })).toContain("schedule.task");
    expect(scheduleErrors({ cadence: "every-fortnight", task: "Do the thing." })).toContain("schedule.cadence");
    expect(scheduleErrors({ cadence: "daily", task: "Do the thing." })).toContain("schedule.at");
    expect(scheduleErrors({ cadence: "hourly", at: "09:00", task: "Do the thing." })).toContain(
      "hourly schedule takes no at",
    );
    expect(scheduleErrors({ cadence: "weekly", at: "09:00", task: "Do the thing." })).toContain("weekday");
    expect(scheduleErrors({ cadence: "weekly", weekday: 3, at: "09:00", task: "Do the thing." })).toBe("");
    expect(scheduleErrors({ cadence: "daily", weekday: 3, at: "09:00", task: "Do the thing." })).toContain(
      "only a weekly schedule takes a weekday",
    );
  });

  it("refuses a skill that is not in the launch catalog", () => {
    const bad = fixture();
    const secondAgent = bad.agents[1];
    if (secondAgent === undefined) throw new Error("fixture needs two agents");
    secondAgent.skills = ["made-up-skill"];
    expect(validateTeamBlueprint(bad, skills).errors.join("\n")).toContain(
      '"made-up-skill" is not in the launch catalog',
    );
  });

  it("refuses an unknown lead, a self handoff and an undeclared placeholder", () => {
    const bad = fixture();
    bad.channel.lead = "nobody";
    const firstHandoff = bad.handoffs[0];
    const firstAgent = bad.agents[0];
    if (firstHandoff === undefined || firstAgent === undefined) throw new Error("fixture needs a handoff and an agent");
    firstHandoff.to = "lead";
    firstAgent.prompt = "Use {{secret_sauce}}.";
    const errors = validateTeamBlueprint(bad, skills).errors.join("\n");
    expect(errors).toContain("channel.lead");
    expect(errors).toContain("hands work to itself");
    expect(errors).toContain("{{secret_sauce}} is not a declared input");
  });

  it("refuses private data: keys, emails, phone numbers and money amounts", () => {
    for (const leak of [
      "sk-abcdefghijklmnop1234",
      "someone@example.com",
      "+1 415 555 0132",
      "earned $4,200 last month",
      "paid 300 USD",
    ]) {
      const bad = fixture();
      bad.firstBrief = `Start. ${leak}`;
      expect(validateTeamBlueprint(bad, skills).errors.length, leak).toBeGreaterThan(0);
    }
  });

  it("requires provenance and guardrails", () => {
    const bad = JSON.parse(JSON.stringify(fixture()));
    bad.provenance = {};
    bad.guardrails = [];
    expect(validateTeamBlueprint(bad, skills).errors.length).toBeGreaterThanOrEqual(2);
  });

  it("holds every shipped blueprint in marketplace/team-blueprints to the same rules", () => {
    const dir = join(ROOT, "team-blueprints");
    for (const file of readdirSync(dir).filter((name) => name.endsWith(".json"))) {
      const parsed = JSON.parse(readFileSync(join(dir, file), "utf8"));
      expect(validateTeamBlueprint(parsed, skills).errors, file).toEqual([]);
    }
  });
});

describe("installTeam", () => {
  function port(failOn?: string) {
    const calls: string[] = [];
    let n = 0;
    const fake: TeamInstallPort = {
      createAgent: async (input) => {
        if (input.name === failOn) throw new Error("create failed");
        calls.push(`agent:${input.name}`);
        return `a${++n}`;
      },
      createChannel: async (input) => {
        calls.push(`channel:${input.leadAgentId}:${input.memberAgentIds.join(",")}`);
        return "c1";
      },
      post: async (channel, lead, message) => void calls.push(`post:${channel}:${lead}:${message}`),
    };
    return { fake, calls };
  }

  it("creates agents with their skills, then the channel with the lead, then posts the brief", async () => {
    const { fake, calls } = port();
    const team = await installTeam(fixture(), { niche: "pet shops" }, skills, fake);
    expect(calls).toEqual(["agent:Lead", "agent:Doer", "channel:a1:a1,a2", "post:c1:a1:Start with pet shops."]);
    expect(team).toMatchObject({ channelId: "c1", agentIds: { lead: "a1", doer: "a2" } });
  });

  it("names each member's skills in its description, since every agent sees the shared skills folder", async () => {
    const descriptions: string[] = [];
    const fake: TeamInstallPort = {
      createAgent: async (input) => {
        descriptions.push(input.description);
        return `a${descriptions.length}`;
      },
      createChannel: async () => "c1",
      post: async () => undefined,
    };
    await installTeam(fixture(), { niche: "pet shops" }, skills, fake);
    expect(descriptions[0]).toContain("Skills to use from your skills folder: project-plan.");
    expect(descriptions[1]).toContain("outreach-draft");
  });

  it("creates nothing when an input is empty", async () => {
    const { fake, calls } = port();
    await expect(installTeam(fixture(), { niche: " " }, skills, fake)).rejects.toThrow('The input "niche" is empty');
    expect(calls).toEqual([]);
  });

  it("reports what was already made when a later step fails", async () => {
    const { fake } = port("Doer");
    await expect(installTeam(fixture(), { niche: "x" }, skills, fake)).rejects.toThrow("Already created: lead");
  });

  it("writes the handoffs and the always-ask list into the room rules", () => {
    const rules = roomRules(fixture());
    expect(rules).toContain(
      "Lead -> Doer: when a task is ready. Pass: a message with the brief. Done when: the draft is posted.",
    );
    expect(rules).toContain("Always ask the user first:\n- Sending anything as the user.");
  });
});

describe("fillInputs", () => {
  it("fills every placeholder and refuses an empty value", () => {
    expect(fillInputs("a {{x}} b {{ x }}", { x: "1" })).toBe("a 1 b 1");
    expect(() => fillInputs("{{y}}", {})).toThrow('The input "y" is empty');
  });
});

describe("team_blueprints tool", () => {
  const inputs = { product: "a coding agent", focus: "GPU credits" };
  afterEach(() => setTeamSkillInstaller(null));

  it("lists the shipped blueprints and holds each to the validator and the real catalog", async () => {
    expect((await teamBlueprintsTool({})).ok).toBe(true);
    expect(TEAM_BLUEPRINTS.length).toBeGreaterThan(0);
    for (const blueprint of TEAM_BLUEPRINTS)
      expect(validateTeamBlueprint(blueprint, skills).errors, blueprint.id).toEqual([]);
  });

  it("without the user's yes it returns a summary, installs nothing and gives no create calls", async () => {
    const calls: string[][] = [];
    setTeamSkillInstaller(async (slugs) => {
      calls.push([...slugs]);
      return { installed: slugs.length, existing: 0, issues: [] };
    });
    const result = await teamBlueprintsTool({ id: "money-hungry-dog", inputs });
    expect(result.ok).toBe(true);
    const text = JSON.stringify(result);
    expect(text).toContain("needs_user_yes");
    expect(text).not.toContain("createAgent");
    expect(calls).toEqual([]);
  });

  it("with the yes it installs exactly the team's skills, then returns the create calls", async () => {
    const calls: string[][] = [];
    setTeamSkillInstaller(async (slugs) => {
      calls.push([...slugs]);
      return { installed: slugs.length, existing: 0, issues: [] };
    });
    const result = await teamBlueprintsTool({ id: "money-hungry-dog", inputs, userConfirmed: true });
    expect(result.ok).toBe(true);
    expect(JSON.stringify(result)).toContain("a coding agent");
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("credits-triage");
    for (const slug of calls[0] ?? []) expect(skills.has(slug)).toBe(true);
  });

  it("makes no team when the skills cannot be installed", async () => {
    expect((await teamBlueprintsTool({ id: "money-hungry-dog", inputs, userConfirmed: true })).ok).toBe(false);
    setTeamSkillInstaller(async () => {
      throw new Error("disk full");
    });
    expect((await teamBlueprintsTool({ id: "money-hungry-dog", inputs, userConfirmed: true })).ok).toBe(false);
  });

  it("refuses a missing input and an unknown id", async () => {
    expect((await teamBlueprintsTool({ id: "money-hungry-dog", inputs: { product: "x" } })).ok).toBe(false);
    expect((await teamBlueprintsTool({ id: "nope" })).ok).toBe(false);
  });

  it("reports missing required skills without returning team creation calls", async () => {
    setTeamSkillInstaller(async (slugs) => ({
      installed: slugs.length - 1,
      existing: 0,
      issues: [{ entry: "credits-triage", reason: "missing" }],
    }));
    const result = await teamBlueprintsTool({ id: "money-hungry-dog", inputs, userConfirmed: true });
    expect(result).toEqual({ ok: false, error: expect.stringContaining("credits-triage") });
  });
});

describe("starter crews", () => {
  it("each one resolves to a shipped blueprint with the same members", () => {
    for (const team of STARTER_TEAMS) {
      expect(team.blueprintId, team.id).toBeDefined();
      const blueprint = TEAM_BLUEPRINTS.find((candidate) => candidate.id === team.blueprintId);
      expect(blueprint, team.blueprintId).toBeDefined();
      if (!blueprint) continue;
      expect(
        blueprint.agents.map((agent) => agent.name),
        `${team.id} members`,
      ).toEqual(team.members.map((member) => member.name));
    }
  });
});

describe("member schedules", () => {
  it("gives a scheduled member its routine through the install port", async () => {
    const calls: string[] = [];
    const team = fixture();
    const [lead] = team.agents;
    if (!lead) throw new Error("The fixture lost its first agent.");
    lead.schedule = { cadence: "weekly", weekday: 3, at: "16:00", task: "Reconcile the week." };
    await installTeam(team, { niche: "gardening" }, skills, {
      createAgent: async (input) => `a-${input.name}`,
      createChannel: async () => "c1",
      post: async () => undefined,
      schedule: async ({ agentId, task, cadence, at, weekday }) => {
        calls.push(`${agentId}|${cadence}|${at}|${weekday}|${task}`);
      },
    });
    expect(calls).toEqual(["a-Lead|weekly|16:00|3|Reconcile the week."]);
  });
});
