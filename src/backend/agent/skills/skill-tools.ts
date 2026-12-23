import { INPUT_LIMITS } from "@dani-dex/contracts/input-limits";
import type {
  CreateLocalSkillInput,
  InstalledSkill,
  LocalSkillRevisionInput,
  MarketplaceSkillDetail,
  ReviseLocalSkillInput,
  SetEnabledSkillInput,
  SkillConversationEvent,
  TeachSkillDraft,
  TeachTraceSummary,
  UninstallSkillInput,
} from "@dani-dex/contracts/ipc";
import { GITHUB_SKILL_ID_MAX_LENGTH } from "@dani-dex/contracts/ipc";
import { sourceText } from "@dani-dex/i18n/source";
import { Effect } from "effect";
import { z } from "zod";
import { ToolOperationFailed, toolStep } from "../tools/tool-operation";

const sourcePath = z.string().min(1).max(INPUT_LIMITS.path);
const skillId = z.string().regex(/^local-skill-[\da-f-]{36}$/u);
const revision = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const createSkillSchema = z.object({ sourcePath }).strict();
export const reviseSkillSchema = z.object({ skillId, expectedRevision: revision, sourcePath }).strict();
export const readSkillSchema = z.object({ skillId, revision: revision.optional() }).strict();
const targetAgentId = z
  .string()
  .trim()
  .min(1)
  .max(INPUT_LIMITS.identifier)
  .describe("Stable id from list_agents; omit for yourself.")
  .optional();
const installedSkillId = z.string().trim().min(1).max(GITHUB_SKILL_ID_MAX_LENGTH);
export const installLocalSkillSchema = z.object({ agentId: targetAgentId, skillId, revision }).strict();
const setSkillEnabledSchema = z
  .object({ agentId: targetAgentId, skillId: installedSkillId, enabled: z.boolean() })
  .strict();
const uninstallSkillSchema = z.object({ agentId: targetAgentId, skillId: installedSkillId }).strict();

const workflowId = z.string().regex(/^[\da-f-]{36}$/u);
const draftWorkflowSkillSchema = z.object({ workflowId }).strict();
const replayWorkflowSchema = z
  .object({
    workflowId,
    tabId: z.string().min(1).max(200).optional(),
    parameters: z.record(z.string().max(100), z.string().max(4000)).default({}),
  })
  .strict();
interface ReplayTaughtWorkflowInput {
  agentId: string;
  workflowId: string;
  tabId?: string | undefined;
  parameters: Record<string, string>;
}

export interface UnreadableLocalSkill {
  skillId: string;
  error: string;
}

export interface LocalSkillListing {
  skills: MarketplaceSkillDetail[];
  unreadable: UnreadableLocalSkill[];
}

export interface LocalSkillTools {
  create(input: CreateLocalSkillInput): Effect.Effect<MarketplaceSkillDetail, ToolOperationFailed>;
  revise(input: ReviseLocalSkillInput): Effect.Effect<MarketplaceSkillDetail, ToolOperationFailed>;
  list(): Effect.Effect<LocalSkillListing, ToolOperationFailed>;
  get(
    input: LocalSkillRevisionInput,
  ): Effect.Effect<MarketplaceSkillDetail & { archivePath: string }, ToolOperationFailed>;
  install(
    input: LocalSkillRevisionInput & { agentId: string; revision: number },
  ): Effect.Effect<InstalledSkill, ToolOperationFailed>;
  listInstalled(agentId: string): Effect.Effect<InstalledSkill[], ToolOperationFailed>;
  setEnabled(input: SetEnabledSkillInput): Effect.Effect<InstalledSkill, ToolOperationFailed>;
  uninstall(input: UninstallSkillInput): Effect.Effect<void, ToolOperationFailed>;
  taughtWorkflows(): Effect.Effect<TeachTraceSummary[], ToolOperationFailed>;
  draftTaughtWorkflow(id: string): Effect.Effect<TeachSkillDraft, ToolOperationFailed>;
  replayTaughtWorkflow(input: ReplayTaughtWorkflowInput): Effect.Effect<unknown, ToolOperationFailed>;
}

export const LOCAL_SKILL_TOOL_DEFINITIONS = [
  {
    name: "create_skill",
    description:
      "On request, create a reusable skill from a workspace folder. Follow openbot-skill-creator. Saves to the shared local library and installs for you; no publishing or script execution.",
    shape: createSkillSchema.shape,
  },
  {
    name: "revise_skill",
    description:
      "On request, publish a local skill revision from a workspace folder. Read first; pass expectedRevision. Installs only for you. Editing installed copies blocks updates; never do it.",
    shape: reviseSkillSchema.shape,
  },
  {
    name: "list_local_skills",
    description: "List shared skills stored on this computer, including their current revisions.",
    shape: {},
  },
  {
    name: "read_local_skill",
    description: "Read a local skill's instructions, file list and revision before using or revising it.",
    shape: readSkillSchema.shape,
  },
  {
    name: "install_local_skill",
    description:
      "On request, add or update a local skill to the selected revision for yourself or another local agent. Keeps disabled state; never overwrites modified files.",
    shape: installLocalSkillSchema.shape,
  },
  {
    name: "list_taught_workflows",
    description: "List Teach mode demos (id, name, app, status, step count) when asked to learn or repeat them.",
    shape: {},
  },
  {
    name: "draft_workflow_skill",
    description:
      "Draft SKILL.md from a finished taught workflow: numbered steps with a check after each, parameters for typed or secret values, and stop on mismatch. Typed text is never recorded; every value is a parameter. Write the returned Markdown in a workspace folder named for the slug, review it, then call create_skill.",
    shape: draftWorkflowSkillSchema.shape,
  },
  {
    name: "replay_taught_workflow",
    description:
      "Run a taught browser or desktop workflow step by step when the user asks. Pass the workflowId and parameters keyed by the names draft_workflow_skill shows for typed or secret values. For a browser workflow, also pass the tabId of one of your own browser tabs. For a desktop workflow, open the taught app at the starting screen and omit tabId. It stops when a value or target is missing or an action fails. Returns completed with a step count, or stopped with the step and reason.",
    shape: replayWorkflowSchema.shape,
  },
  {
    name: "set_skill_enabled",
    description:
      "Enable or disable an installed skill for yourself or another local agent. Get skillId from read_agent. Cannot disable modified skills.",
    shape: setSkillEnabledSchema.shape,
  },
  {
    name: "uninstall_skill",
    description:
      "On request, uninstall a skill for yourself or another local agent. Get skillId from read_agent. Cannot remove workspace skills. Only the user can remove modified skills. Keeps the local library copy.",
    shape: uninstallSkillSchema.shape,
  },
];

function skillToolSummary(skill: MarketplaceSkillDetail) {
  return {
    id: skill.id,
    slug: skill.slug,
    name: skill.name,
    description: skill.description,
    version: skill.version,
    updatedAt: skill.updatedAt,
  };
}

function skillToolDetail(skill: MarketplaceSkillDetail) {
  return {
    ...skillToolSummary(skill),
    files: skill.files,
    instructions: skill.instructions,
    ...(skill.examplePrompt ? { examplePrompt: skill.examplePrompt } : {}),
  };
}

export const runLocalSkillTool = Effect.fn("SkillTools.run")(function* (
  api: LocalSkillTools,
  agentId: string,
  tool: string,
  args: unknown,
  targetAgent: (agentId: string | undefined) => string,
  onChanged?: (event: SkillConversationEvent) => void,
) {
  switch (tool) {
    case "create_skill": {
      const input = yield* toolStep(() => createSkillSchema.parse(args));
      const skill = yield* api.create({ agentId, ...input });
      onChanged?.({ action: "created", skillId: skill.id, revision: skill.version, skillName: skill.name });
      return skillToolDetail(skill);
    }
    case "revise_skill": {
      const input = yield* toolStep(() => reviseSkillSchema.parse(args));
      const skill = yield* api.revise({ agentId, ...input });
      onChanged?.({ action: "revised", skillId: skill.id, revision: skill.version, skillName: skill.name });
      return skillToolDetail(skill);
    }
    case "read_local_skill": {
      const input = yield* toolStep(() => readSkillSchema.parse(args));
      const skill = yield* api.get({
        skillId: input.skillId,
        ...(input.revision === undefined ? {} : { revision: input.revision }),
      });
      return { ...skillToolDetail(skill), archivePath: skill.archivePath };
    }
    case "install_local_skill": {
      const input = yield* toolStep(() => installLocalSkillSchema.parse(args));
      const target = yield* toolStep(() => targetAgent(input.agentId));
      const skill = yield* api.install({ ...input, agentId: target });
      onChanged?.({
        action: "installed",
        skillId: skill.skillId,
        revision: skill.installedVersion,
        skillName: skill.name,
      });
      return skill;
    }
    case "list_local_skills": {
      const { skills, unreadable } = yield* api.list();
      const listed = skills.map(skillToolSummary);
      return unreadable.length ? { skills: listed, unreadable } : listed;
    }
    case "list_taught_workflows":
      return yield* api.taughtWorkflows();
    case "draft_workflow_skill": {
      const input = yield* toolStep(() => draftWorkflowSkillSchema.parse(args));
      return yield* api.draftTaughtWorkflow(input.workflowId);
    }
    case "replay_taught_workflow": {
      const input = yield* toolStep(() => replayWorkflowSchema.parse(args));
      return yield* api.replayTaughtWorkflow({ agentId, ...input });
    }
    case "set_skill_enabled": {
      const input = yield* toolStep(() => setSkillEnabledSchema.parse(args));
      const target = yield* toolStep(() => targetAgent(input.agentId));
      return yield* api.setEnabled({ ...input, agentId: target });
    }
    case "uninstall_skill": {
      const input = yield* toolStep(() => uninstallSkillSchema.parse(args));
      const target = yield* toolStep(() => targetAgent(input.agentId));
      const installed = yield* api.listInstalled(target);
      if (!installed.some((skill) => skill.skillId === input.skillId && skill.origin !== "workspace")) {
        return yield* new ToolOperationFailed({ cause: new Error(sourceText("error.skill.notFound")) });
      }
      yield* api.uninstall({ agentId: target, skillId: input.skillId });
      return { agentId: target, skillId: input.skillId, removed: true };
    }
    default:
      return yield* new ToolOperationFailed({ cause: new Error("Unknown local skill tool.") });
  }
});
