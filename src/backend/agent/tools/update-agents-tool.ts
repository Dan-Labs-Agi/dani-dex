import {
  AGENT_PROVIDERS,
  type AgentModelOption,
  type AgentSummary,
  agentComputerUseEnabled,
  workspaceAccessEnforced,
} from "@dani-dex/contracts/ipc";
import { sourceText } from "@dani-dex/i18n/source";
import { createDaniDexLogger } from "@dani-dex/logging";
import { Effect } from "effect";
import type { DynamicToolCallParams } from "../../protocol";
import type { ToolApprovalDecision } from "../attention-registry";
import {
  profileToolErrorMessage,
  restrictionInput,
  updateAgentsToolSchema,
  widensAgentSettings,
} from "../profiles/profile-tools";
import { unknownAgentMessage } from "../profiles/unknown-agent";
import {
  agentReasoningEffort,
  requestedRuntime,
  requestedToolModel,
  requireRunnableChange,
} from "../providers/model-tools";
import { type DaniDexToolResponse, daniDexToolResult } from "../routines/routine-tools";
import type { DaniDexToolRouterHooks } from "./dani-dex-tool-router-hooks";
import { ToolOperationFailed, toolStep } from "./tool-operation";

const logger = createDaniDexLogger("update-agents-tool");

function agentSettings(agent: AgentSummary, models: AgentModelOption[]) {
  return {
    name: agent.name,
    provider: agent.provider,
    model: agent.model,
    ...agentReasoningEffort(agent, models),
    ...(agent.pendingRuntime ? { pendingRuntime: agent.pendingRuntime } : {}),
    access: workspaceAccessEnforced(agent) ? "workspace" : "full",
    computerUse: agentComputerUseEnabled(agent),
    notifications: agent.notifications,
  };
}

type AgentResult =
  | ({ agentId: string; ok: true } & ReturnType<typeof agentSettings>)
  | { agentId: string; ok: false; error: string };

export const handleUpdateAgentsTool = Effect.fn("UpdateAgentsTool.handle")(
  function* (
    params: DynamicToolCallParams,
    senderAgentId: string,
    hooks: Pick<
      DaniDexToolRouterHooks,
      | "listAgents"
      | "listModels"
      | "agentModels"
      | "providerAccounts"
      | "providerStatuses"
      | "updateAgent"
      | "redactMcp"
    >,
    owner: {
      requestedByPerson: boolean;
      approve(reason: string): Effect.Effect<ToolApprovalDecision, ToolOperationFailed>;
    },
  ): Effect.fn.Return<DaniDexToolResponse, ToolOperationFailed> {
    const { agentIds, provider, model, reasoningEffort, access, computerUse, notifications } =
      updateAgentsToolSchema.parse(params.arguments, { reportInput: true });
    const runtimeRequest = { provider, model, reasoningEffort };
    if ([provider, model, reasoningEffort, access, computerUse, notifications].every((value) => value === undefined)) {
      throw new Error("At least one setting is required.");
    }
    if (!hooks.listAgents().some((agent) => agent.id === senderAgentId)) {
      throw new Error("The calling agent no longer exists.");
    }
    if (provider !== undefined || model !== undefined) {
      const accountOnly = AGENT_PROVIDERS.flatMap((id) =>
        (hooks.providerAccounts(id) ?? []).flatMap((account) => account.models ?? []),
      );
      requestedToolModel(runtimeRequest, [...hooks.listModels(), ...accountOnly]);
    }
    const granted = new Set<string>();
    if (computerUse === true && owner.requestedByPerson) {
      const agents = hooks.listAgents();
      const off = [...new Set(agentIds)].flatMap((id) =>
        agents.filter((agent) => agent.id === id && widensAgentSettings(agent, undefined, true)),
      );
      if (off.length > 0) {
        const decision = yield* owner.approve(
          sourceText("status.agent.computerUseOn", { names: off.map(({ name }) => JSON.stringify(name)).join(", ") }),
        );
        if (decision !== "accept") {
          return daniDexToolResult({
            status: decision === "cancel" ? "cancelled" : "declined",
            next:
              decision === "cancel"
                ? "Nobody answered the card, so no setting changed."
                : "The user selected Deny, so no setting changed. Do not ask again for this request.",
          });
        }
        for (const { id } of off) granted.add(id);
      }
    }
    const failed = (agentId: string, message: string): AgentResult => ({ agentId, ok: false, error: message });
    const failure = (agentId: string, cause: unknown) =>
      Effect.sync(() => {
        const message = hooks.redactMcp(profileToolErrorMessage(cause));
        logger.warn("An agent in update_agents was not updated.", { agentId, error: message });
        return failed(agentId, message);
      });

    const results = yield* Effect.forEach(agentIds, (agentId) =>
      Effect.gen(function* () {
        const agents = hooks.listAgents();
        const target = agents.find((agent) => agent.id === agentId);
        if (!target) return failed(agentId, unknownAgentMessage(agentId, agents));
        if (widensAgentSettings(target, access, granted.has(agentId) ? undefined : computerUse)) {
          return failed(agentId, sourceText("error.agent.onlyUserWidensSettings"));
        }
        const ownProvider = provider ?? target.provider;
        const models = hooks.agentModels({
          provider: ownProvider,
          providerAccountId: ownProvider === target.provider ? target.providerAccountId : undefined,
        });
        const runtime = yield* toolStep(() => requestedRuntime(target, runtimeRequest, models));
        yield* toolStep(() => requireRunnableChange(target, runtime, hooks.providerStatuses()));
        const updated = yield* hooks.updateAgent(
          {
            agentId,
            ...(notifications === undefined ? {} : { notifications }),
            ...runtime,
            ...restrictionInput(access, computerUse),
            ...(granted.has(agentId) ? { computerUse: true } : {}),
          },
          senderAgentId,
        );
        const updatedModels = hooks.agentModels({
          provider: updated.provider,
          providerAccountId: updated.providerAccountId,
        });
        return { agentId, ok: true, ...agentSettings(updated, updatedModels) } satisfies AgentResult;
      }).pipe(
        Effect.catch((error) => failure(agentId, error.cause)),
        Effect.catchDefect((defect) => failure(agentId, defect)),
        Effect.uninterruptible,
      ),
    );
    const updatedCount = results.filter((result) => result.ok).length;
    return daniDexToolResult({ updated: updatedCount, failed: results.length - updatedCount, results });
  },
  Effect.catchDefect((cause) => Effect.fail(new ToolOperationFailed({ cause }))),
);
