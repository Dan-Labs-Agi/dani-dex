/**
 * An Agent Team blueprint: a whole team of agents that spawn together in one channel, with roles, skills and
 * handoffs written down. One JSON file per blueprint. It extends the starter teams in `team-templates.ts` (members
 * only) with skills, a shared channel, handoffs, guardrails and provenance. See docs/architecture/team-blueprints.md.
 */
export const TEAM_BLUEPRINT_SCHEMA_VERSION = 1;

/** The agent description holds this prompt plus the shared rules, and is limited to 2,000 characters. */
export const BLUEPRINT_PROMPT_MAX = 1_300;

export interface TeamBlueprintAgent {
  /** Stable key inside the template. Handoffs, the channel lead and prompts name agents by key. */
  key: string;
  name: string;
  title: string;
  /** The agent's job, up to BLUEPRINT_PROMPT_MAX characters. May hold {{input}} placeholders from `inputs`. */
  prompt: string;
  avatarSeed: string;
  avatarHue: number;
  /** Slugs from marketplace/production-catalog/skills or its bundles. Nothing else may be attached. */
  skills: string[];
  access: "workspace" | "full";
  computerUse: boolean;
  /** A cadence suited to the role, so the member acts on its own rather than waiting for a prompt. */
  schedule?: TeamBlueprintSchedule | undefined;
}

export type TeamBlueprintScheduleCadence = "hourly" | "daily" | "weekdays" | "weekly";

/** When an agent acts on its own. Absent means it only works when someone asks. */
export interface TeamBlueprintSchedule {
  /** How often the agent starts a run. */
  cadence: TeamBlueprintScheduleCadence;
  /** Local wall-clock time, HH:MM, for daily, weekdays and weekly. An hourly schedule has none. */
  at?: string | undefined;
  /** The day of the week a weekly cadence runs on: 0 is Sunday. Only a weekly schedule has one. */
  weekday?: number | undefined;
  /** What the agent does on that cadence, in one line. */
  task: string;
}

export interface TeamBlueprintHandoff {
  from: string;
  to: string;
  /** What makes the sender pass work on. */
  trigger: string;
  /** What is passed: a file path pattern or a message shape. */
  artifact: string;
  /** When the receiver is finished and the work returns. */
  doneWhen: string;
}

export interface TeamBlueprintInput {
  key: string;
  label: string;
  /** A harmless example shown in the form. Never a real value. */
  example?: string;
}

export interface InstallTeamBlueprintInput {
  id: string;
  inputs: Record<string, string>;
}

export interface InstallTeamBlueprintResult {
  channelId: string;
  channelName: string;
  agentIds: string[];
}

export interface TeamBlueprint {
  schemaVersion: typeof TEAM_BLUEPRINT_SCHEMA_VERSION;
  id: string;
  version: string;
  name: string;
  tagline: string;
  tags: string[];
  agents: TeamBlueprintAgent[];
  channel: {
    name: string;
    /** The room rules every member reads: how to talk, where work is posted, what a finished task looks like. */
    instructions: string;
    lead: string;
    isolated: boolean;
  };
  handoffs: TeamBlueprintHandoff[];
  /** What always needs the user's yes: spending, sending as them, applications, anything hard to undo. */
  guardrails: string[];
  inputs: TeamBlueprintInput[];
  /** The brief the lead gets once the team exists. */
  firstBrief: string;
  /** Who proved this workflow and on what. A template without it is refused. */
  provenance: { source: string; proven: string };
}
