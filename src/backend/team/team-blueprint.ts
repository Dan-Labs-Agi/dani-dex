import { INPUT_LIMITS } from "@dani-dex/contracts/input-limits";
import { isAvatarHue, isAvatarSeed } from "@dani-dex/contracts/ipc";
import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import {
  BLUEPRINT_PROMPT_MAX,
  TEAM_BLUEPRINT_SCHEMA_VERSION,
  type TeamBlueprint,
  type TeamBlueprintScheduleCadence,
} from "@dani-dex/contracts/team-blueprint";
import { TEAM_SHARED_RULES } from "@dani-dex/contracts/team-templates";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const VERSION = /^\d+\.\d+\.\d+$/u;
const PLACEHOLDER = /\{\{\s*([a-zA-Z0-9_-]+)\s*\}\}/gu;
const MAX_AGENTS = 12;

/** Things a shared template must never carry: keys, emails, phone numbers and money amounts. */
const PRIVATE_PATTERNS: readonly [string, RegExp][] = [
  ["an API key or token", /\b(?:sk|pk|ghp|gho|xox[baprs]|AKIA)[-_A-Za-z0-9]{12,}|\bBearer\s+[A-Za-z0-9._-]{16,}/u],
  ["an email address", /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/u],
  ["a phone number", /(?<![\w.])\+?\d[\d\s().-]{9,}\d(?![\w.])/u],
  ["a money amount", /[$€£₹]\s?\d|\b\d[\d,.]*\s?(?:usd|eur|gbp|inr|dollars|rupees)\b/iu],
];

export interface TeamBlueprintReport {
  readonly errors: readonly string[];
}

const text = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";
const textList = (value: unknown): value is string[] => Array.isArray(value) && value.every(text);

/**
 * Checks a template file. `knownSkills` is every skill slug in the launch catalog: a template may attach only those,
 * so no template can name a skill that does not exist.
 */
const SCHEDULE_CADENCES: ReadonlySet<string> = new Set(["hourly", "daily", "weekdays", "weekly"]);
const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/u;

export function validateTeamBlueprint(value: unknown, knownSkills: ReadonlySet<string>): TeamBlueprintReport {
  const errors: string[] = [];
  const fail = (message: string) => void errors.push(message);
  if (!isDynamicRecord(value)) return { errors: ["The template is not an object."] };
  if (value.schemaVersion !== TEAM_BLUEPRINT_SCHEMA_VERSION)
    fail(`schemaVersion must be ${TEAM_BLUEPRINT_SCHEMA_VERSION}.`);
  if (!text(value.id) || !SLUG.test(value.id)) fail("id must be a lowercase slug.");
  if (!text(value.version) || !VERSION.test(value.version)) fail("version must look like 1.0.0.");
  for (const key of ["name", "tagline", "firstBrief"] as const) if (!text(value[key])) fail(`${key} is required.`);
  if (!textList(value.tags)) fail("tags must be a list of text.");
  if (!textList(value.guardrails) || value.guardrails.length === 0)
    fail("guardrails must list what needs the user's yes.");
  const provenance = isDynamicRecord(value.provenance) ? value.provenance : undefined;
  if (!provenance || !text(provenance.source) || !text(provenance.proven))
    fail("provenance needs source and proven: who ran this workflow and what it produced.");

  const inputKeys = new Set<string>();
  const inputText: unknown[] = [];
  if (!Array.isArray(value.inputs)) fail("inputs must be a list.");
  else
    for (const input of value.inputs) {
      if (!isDynamicRecord(input) || !text(input.key) || !SLUG.test(input.key) || !text(input.label))
        fail("Each input needs a slug key and a label.");
      else if (inputKeys.has(input.key)) fail(`Input ${input.key} is listed twice.`);
      else {
        inputKeys.add(input.key);
        inputText.push(input.label, input.example ?? "");
      }
    }

  const agentKeys = new Set<string>();
  const agentText: string[] = [];
  if (!Array.isArray(value.agents) || value.agents.length === 0 || value.agents.length > MAX_AGENTS)
    fail(`agents must hold 1 to ${MAX_AGENTS} agents.`);
  else
    for (const agent of value.agents) {
      if (!isDynamicRecord(agent) || !text(agent.key) || !SLUG.test(agent.key)) {
        fail("Each agent needs a slug key.");
        continue;
      }
      if (agentKeys.has(agent.key)) fail(`Agent ${agent.key} is listed twice.`);
      agentKeys.add(agent.key);
      for (const key of ["name", "title", "prompt"] as const) {
        const field = agent[key];
        if (!text(field)) fail(`Agent ${agent.key}: ${key} is required.`);
        else agentText.push(field);
      }
      if (text(agent.prompt) && agent.prompt.length > BLUEPRINT_PROMPT_MAX)
        fail(`Agent ${agent.key}: prompt is over ${BLUEPRINT_PROMPT_MAX} characters.`);
      if (text(agent.name) && agent.name.length > INPUT_LIMITS.agentName) fail(`Agent ${agent.key}: name is too long.`);
      if (text(agent.title) && agent.title.length > INPUT_LIMITS.agentTitle)
        fail(`Agent ${agent.key}: title is too long.`);
      if (!isAvatarSeed(agent.avatarSeed) || !isAvatarHue(agent.avatarHue))
        fail(`Agent ${agent.key}: avatarSeed or avatarHue is not valid.`);
      if (agent.access !== "workspace" && agent.access !== "full")
        fail(`Agent ${agent.key}: access must be workspace or full.`);
      if (typeof agent.computerUse !== "boolean") fail(`Agent ${agent.key}: computerUse must be true or false.`);
      if (agent.schedule !== undefined) {
        const schedule = isDynamicRecord(agent.schedule) ? agent.schedule : undefined;
        const cadence = schedule ? String(schedule.cadence) : "";
        if (!SCHEDULE_CADENCES.has(cadence))
          fail(`Agent ${agent.key}: schedule.cadence must be one of ${[...SCHEDULE_CADENCES].join(", ")}.`);
        else {
          if (!text(schedule?.task)) fail(`Agent ${agent.key}: schedule.task must say what the agent does.`);
          if (cadence === "hourly") {
            if (schedule?.at !== undefined) fail(`Agent ${agent.key}: an hourly schedule takes no at time.`);
          } else if (!text(schedule?.at) || !CLOCK_TIME.test(String(schedule?.at)))
            fail(`Agent ${agent.key}: schedule.at must be a local time like 09:00.`);
          const weekday = schedule?.weekday;
          if (cadence === "weekly") {
            if (typeof weekday !== "number" || !Number.isInteger(weekday) || weekday < 0 || weekday > 6)
              fail(`Agent ${agent.key}: a weekly schedule needs weekday 0 to 6.`);
          } else if (weekday !== undefined) fail(`Agent ${agent.key}: only a weekly schedule takes a weekday.`);
        }
      }
      if (!textList(agent.skills)) fail(`Agent ${agent.key}: skills must be a list of slugs.`);
      else
        for (const skill of agent.skills)
          if (!knownSkills.has(skill)) fail(`Agent ${agent.key}: skill "${skill}" is not in the launch catalog.`);
      if (text(agent.prompt))
        for (const [, name] of agent.prompt.matchAll(PLACEHOLDER))
          if (name && !inputKeys.has(name)) fail(`Agent ${agent.key}: {{${name}}} is not a declared input.`);
    }

  const channel = isDynamicRecord(value.channel) ? value.channel : undefined;
  if (!channel || !text(channel.name) || !text(channel.instructions) || typeof channel.isolated !== "boolean")
    fail("channel needs name, instructions and isolated.");
  else if (!text(channel.lead) || !agentKeys.has(channel.lead)) fail("channel.lead must be an agent key.");

  const handoffText: string[] = [];
  if (!Array.isArray(value.handoffs) || value.handoffs.length === 0) fail("handoffs must describe how work moves.");
  else
    for (const handoff of value.handoffs) {
      if (!isDynamicRecord(handoff) || !agentKeys.has(String(handoff.from)) || !agentKeys.has(String(handoff.to)))
        fail("Each handoff must run between two agent keys.");
      else if (handoff.from === handoff.to) fail(`Handoff ${handoff.from} -> ${handoff.to} hands work to itself.`);
      else {
        for (const key of ["trigger", "artifact", "doneWhen"] as const) {
          const field = handoff[key];
          if (!text(field)) fail(`Handoff ${handoff.from} -> ${handoff.to}: ${key} is required.`);
          else handoffText.push(field);
        }
      }
    }

  if (errors.length === 0) {
    const contents = [
      value.name,
      value.tagline,
      channel?.instructions,
      value.firstBrief,
      provenance?.source,
      provenance?.proven,
      ...(textList(value.guardrails) ? value.guardrails : []),
      ...(textList(value.tags) ? value.tags : []),
      ...agentText,
      ...handoffText,
      ...inputText.map(String),
    ];
    for (const content of contents.filter(text))
      for (const [what, pattern] of PRIVATE_PATTERNS)
        if (pattern.test(content)) fail(`The template contains ${what}: "${content.slice(0, 40)}..."`);
  }
  return { errors };
}

/** Fills {{input}} placeholders. A missing input is an error, never an empty string. */
export function fillInputs(content: string, values: Readonly<Record<string, string>>): string {
  return content.replace(PLACEHOLDER, (_match, name: string) => {
    const filled = values[name];
    if (filled === undefined || filled.trim() === "") throw new Error(`The input "${name}" is empty.`);
    return filled.trim();
  });
}

/** What the installer needs from the app. The wiring supplies it from the same functions the agent tools use. */
export interface TeamInstallPort {
  createAgent(input: {
    name: string;
    title: string;
    description: string;
    initialMessage: string;
    avatarSeed: string;
    avatarHue: number;
    access: "workspace" | "full";
    computerUse: boolean;
  }): Promise<string>;
  createChannel(input: {
    name: string;
    instructions: string;
    memberAgentIds: string[];
    leadAgentId: string;
    isolated: boolean;
  }): Promise<string>;
  post(channelId: string, leadAgentId: string, message: string): Promise<void>;
  /** Gives a member the routine that runs its task on the cadence the blueprint gives it. */
  schedule?(input: {
    agentId: string;
    name: string;
    task: string;
    cadence: TeamBlueprintScheduleCadence;
    at?: string;
    weekday?: number;
  }): Promise<void>;
}

export interface InstalledTeam {
  templateId: string;
  version: string;
  channelId: string;
  agentIds: Record<string, string>;
}

/** One member's description: its job filled with the inputs, then the rules every teammate follows. */
export function memberDescription(job: string, skills: readonly string[], template: TeamBlueprint): string {
  // Every agent already sees the shared skills folder, so the description only names the skills to reach for.
  const lines = [
    job,
    "",
    `Skills to use from your skills folder: ${skills.join(", ")}.`,
    "",
    `You are part of the team "${template.name}". Work happens in its channel.`,
    "",
    "Rules every teammate follows:",
  ];
  lines.push(...TEAM_SHARED_RULES.map((rule) => `- ${rule}`));
  const description = lines.join("\n");
  if (description.length > INPUT_LIMITS.agentDescription)
    throw new Error("A member's description is too long once inputs are filled.");
  return description;
}

/** The room rules plus the handoff table, written into the channel so every member reads the same thing. */
export function roomRules(template: TeamBlueprint): string {
  const names = new Map(template.agents.map((agent) => [agent.key, agent.name]));
  const handoffs = template.handoffs
    .map(
      (h) =>
        `- ${names.get(h.from)} -> ${names.get(h.to)}: when ${h.trigger}. Pass: ${h.artifact}. Done when: ${h.doneWhen}.`,
    )
    .join("\n");
  const guardrails = template.guardrails.map((line) => `- ${line}`).join("\n");
  return `${template.channel.instructions}\n\nHandoffs:\n${handoffs}\n\nAlways ask the user first:\n${guardrails}`;
}

/**
 * Creates the team. It validates first, fills inputs before anything is created, and on a failure part way it
 * reports what was already made so the caller can remove it. It never retries and never sends anything outside the app.
 */
export async function installTeam(
  template: TeamBlueprint,
  inputs: Readonly<Record<string, string>>,
  knownSkills: ReadonlySet<string>,
  port: TeamInstallPort,
): Promise<InstalledTeam> {
  const report = validateTeamBlueprint(template, knownSkills);
  if (report.errors.length > 0) throw new Error(`This template is not valid: ${report.errors[0]}`);
  const prompts = new Map(template.agents.map((agent) => [agent.key, fillInputs(agent.prompt, inputs)]));
  const brief = fillInputs(template.firstBrief, inputs);
  const agentIds: Record<string, string> = {};
  try {
    for (const agent of template.agents) {
      const id = await port.createAgent({
        name: agent.name,
        title: agent.title,
        description: memberDescription(prompts.get(agent.key) ?? "", agent.skills, template),
        avatarSeed: agent.avatarSeed,
        avatarHue: agent.avatarHue,
        initialMessage: `You are ${agent.name}, ${agent.title}, on the team "${template.name}". Your profile is your role. Wait in the channel for work. Do not start anything yet.`,
        access: agent.access,
        computerUse: agent.computerUse,
      });
      agentIds[agent.key] = id;
      if (agent.schedule && port.schedule) {
        await port.schedule({
          agentId: id,
          name: agent.name,
          task: agent.schedule.task,
          cadence: agent.schedule.cadence,
          ...(agent.schedule.at === undefined ? {} : { at: agent.schedule.at }),
          ...(agent.schedule.weekday === undefined ? {} : { weekday: agent.schedule.weekday }),
        });
      }
    }
    const lead = agentIds[template.channel.lead];
    if (lead === undefined) throw new Error("The channel lead was not created.");
    const channelId = await port.createChannel({
      name: template.channel.name,
      instructions: roomRules(template),
      memberAgentIds: Object.values(agentIds),
      leadAgentId: lead,
      isolated: template.channel.isolated,
    });
    await port.post(channelId, lead, brief);
    return { templateId: template.id, version: template.version, channelId, agentIds };
  } catch (error) {
    const made = Object.keys(agentIds).join(", ") || "nothing";
    throw new Error(
      `The team was not finished. Already created: ${made}. ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}
