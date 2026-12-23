import { join, posix } from "node:path";
import { MANAGED_SKILL_FOLDERS } from "@dani-dex/contracts/agent-providers";
import type { InstalledSkill, TeachTrace } from "@dani-dex/contracts/ipc";
import { registerPublicValues } from "@dani-dex/logging";
import { Effect } from "effect";
import type { LocalSkillTools } from "../../backend/agent/skills/skill-tools";
import { ToolOperationFailed, toToolOperationFailed } from "../../backend/agent/tools/tool-operation";
import type { ReplayResult } from "../../backend/teach/teach-replay";
import { teachSkillDraft } from "../../backend/teach/teach-skill-draft";
import type { SkillMarketplaceService } from "../skills/skill-marketplace-service";

export const keepSkillIdsReadable = (installed: readonly InstalledSkill[]) =>
  Effect.sync(() =>
    registerPublicValues(
      installed
        .filter((skill) => skill.origin !== "workspace")
        .flatMap((skill) => [skill.skillId, ...skill.skillId.split(":")]),
    ),
  );

/** Runs a finished trace on one of an agent's browser tabs. */
export type TeachReplayRunner = (
  agentId: string,
  tabId: string,
  trace: TeachTrace,
  parameters: Readonly<Record<string, string>>,
) => Promise<ReplayResult>;

/** Runs a finished trace on the desktop, with no tab. */
export type DesktopTeachReplayRunner = (
  agentId: string,
  trace: TeachTrace,
  parameters: Readonly<Record<string, string>>,
) => Promise<ReplayResult>;

const teachTraces = async () => (await import("../teach-traces")).teachTraces();

const isDesktopTrace = (trace: TeachTrace): boolean => trace.steps.some((step) => Boolean(step.app?.trim()));

export function localSkillTools(
  skills: SkillMarketplaceService,
  replay?: TeachReplayRunner,
  replayDesktop?: DesktopTeachReplayRunner,
): LocalSkillTools {
  const library = skills.requireLocalLibrary();
  return {
    list: () => library.listWithUnreadable().pipe(toToolOperationFailed),
    get: (input) =>
      Effect.gen(function* () {
        const detail = yield* library.get(input.skillId, input.revision).pipe(toToolOperationFailed);
        return { ...detail, archivePath: join(library.root, detail.id, String(detail.version), "bundle.zip") };
      }),
    revise: (input) =>
      Effect.gen(function* () {
        const installed = yield* skills.installedRevision(input.agentId, input.skillId).pipe(toToolOperationFailed);
        const skill = yield* library
          .revise(input.agentId, input.skillId, input.expectedRevision, input.sourcePath)
          .pipe(toToolOperationFailed);
        if (installed === null) return skill;
        yield* skills.installLocal({ agentId: input.agentId, skillId: skill.id, revision: skill.version }).pipe(
          Effect.mapError(
            (failure) =>
              new ToolOperationFailed({
                cause: new Error(
                  `Skill ${skill.id} was saved as revision ${skill.version}, but your installed copy was not replaced${failure.cause instanceof Error ? `: ${failure.cause.message}` : "."} Install revision ${skill.version} with install_local_skill. Do not revise it again.`,
                ),
              }),
          ),
        );
        return skill;
      }),
    install: (input) =>
      skills.installLocal(input).pipe(
        Effect.tap((skill) => keepSkillIdsReadable([skill])),
        toToolOperationFailed,
      ),
    listInstalled: (agentId) =>
      skills.listInstalled(agentId).pipe(Effect.tap(keepSkillIdsReadable), toToolOperationFailed),
    setEnabled: (input) =>
      skills.setEnabled(input).pipe(
        Effect.tap((skill) => keepSkillIdsReadable([skill])),
        toToolOperationFailed,
      ),
    uninstall: (input) => skills.uninstall(input).pipe(toToolOperationFailed),
    taughtWorkflows: () =>
      Effect.tryPromise({
        try: async () => (await teachTraces()).list(),
        catch: (cause) => new ToolOperationFailed({ cause }),
      }),
    draftTaughtWorkflow: (id) =>
      Effect.tryPromise({
        try: async () => {
          const trace = await (await teachTraces()).get(id);
          if (trace.status !== "ready") throw new Error("Finish the recording first.");
          return teachSkillDraft(trace);
        },
        catch: (cause) => new ToolOperationFailed({ cause }),
      }),
    replayTaughtWorkflow: (input) =>
      Effect.tryPromise({
        try: async () => {
          const trace = await (await teachTraces()).get(input.workflowId);
          if (trace.status !== "ready") throw new Error("Finish the recording first.");
          if (isDesktopTrace(trace)) {
            if (!replayDesktop) throw new Error("Replaying a taught workflow on the desktop is not available here.");
            return replayDesktop(input.agentId, trace, input.parameters);
          }
          if (!replay) throw new Error("Replaying a taught workflow is not available here.");
          if (!input.tabId) throw new Error("A browser workflow needs a tabId.");
          return replay(input.agentId, input.tabId, trace, input.parameters);
        },
        catch: (cause) => new ToolOperationFailed({ cause }),
      }),
    create: (input) =>
      Effect.gen(function* () {
        const skill = yield* library.create(input.agentId, input.sourcePath).pipe(toToolOperationFailed);
        const source = posix.normalize(input.sourcePath);
        if (MANAGED_SKILL_FOLDERS.some((folder) => `/${source}`.endsWith(`/${folder}/${skill.slug}`))) return skill;
        yield* skills.installLocal({ agentId: input.agentId, skillId: skill.id, revision: skill.version }).pipe(
          Effect.mapError(
            (failure) =>
              new ToolOperationFailed({
                cause: new Error(
                  `Skill ${skill.id} was saved as revision ${skill.version}, but installation failed${failure.cause instanceof Error ? `: ${failure.cause.message}` : "."} Read it and retry install_local_skill; do not create it again.`,
                ),
              }),
          ),
        );
        return skill;
      }),
  };
}
