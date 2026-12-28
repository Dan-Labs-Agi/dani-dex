import { createHash } from "node:crypto";
import { agentProviderDescriptor } from "@dani-dex/contracts/agent-providers";
import type {
  AgentModelOption,
  AgentSummary,
  ConversationMessageSender,
  CustomProviderHarness,
} from "@dani-dex/contracts/ipc";
import {
  type AgentModelChoice,
  DEFAULT_CUSTOM_PROVIDER_HARNESS,
  workspaceAccessEnforced,
} from "@dani-dex/contracts/ipc";
import { createDaniDexLogger } from "@dani-dex/logging";
import { canConfineProcesses } from "../process/process-confinement";
import type { AgentProvider } from "../providers/agent-client";
import type { CustomProviderConfig } from "../providers/opencode/opencode-config";
import type { AgentUpdate } from "./agent-service-options";
import { agentProviderAccount } from "./conversation/thread-items";
import { effectiveAgentFolders } from "./instructions/workspace-sandbox";
import type { UsageLimitKey } from "./usage/usage-limit-gate";

const logger = createDaniDexLogger("agent-service");

export const USER_SEND_RETRY_WINDOW_MS = 24 * 60 * 60 * 1000;
export const LIVE_VOICE_RELAYED_LIMIT = 50;
export const FROM_CHROME_LIMIT = 200;

export function userSendKey(
  sender: ConversationMessageSender | undefined,
  agentId: string,
  clientMessageId: string,
): string {
  return `user-send:${createHash("sha256")
    .update(JSON.stringify([sender?.id ?? null, agentId, clientMessageId]))
    .digest("hex")}`;
}

export function agentCreateKey(sender: ConversationMessageSender | undefined, operationId: string): string {
  return `agent-create:${createHash("sha256")
    .update(JSON.stringify([sender?.id ?? null, operationId]))
    .digest("hex")}`;
}
export const MAX_SECTION_TEAMMATES = 32;
export const TASK_STOP_WAIT_MS = 15_000;
export const PARTIAL_LIST_RECHECK_MS = 5_000;
export const CODEX_SESSION_IDLE_RELEASE_MS = 5 * 60_000;
export const CODEX_IDLE_SESSION_LIMIT = 1;

export const POOL_READ_INTERVAL_MS = 4 * 60_000;
export const PROVIDER_ACCOUNT_REMOVAL_POLL_MS = 1_000;

export type ModelMove = "return" | "provider-error" | "next-turn" | "pool";

export const RUNTIME_UPDATE_KEYS: ReadonlySet<string> = new Set([
  "agentId",
  "provider",
  "model",
  "reasoningEffort",
  "providerAccountId",
  "leaveUsageLimit",
]);

export const PROVIDER_BOUND_UPDATE_KEYS: ReadonlySet<string> = new Set(["access", "fastMode", "ultrafast"]);

export function withoutRuntimeFields(update: AgentUpdate): AgentUpdate {
  const fields: AgentUpdate = { ...update };
  for (const key of RUNTIME_UPDATE_KEYS) if (key !== "agentId") Reflect.deleteProperty(fields, key);
  return fields;
}

/** A model id on one of the Dani free routes: "custom:dani-free:<model>", "custom:dani-auto", "dani-free/...". */
export function isDaniRouteModel(model: string | null | undefined): boolean {
  return typeof model === "string" && /dani[-/:](?:free|auto)/iu.test(model);
}

export function agentModelChoice(agent: AgentSummary): AgentModelChoice {
  return {
    provider: agent.provider,
    model: agent.model,
    ...(agent.providerAccountId ? { providerAccountId: agent.providerAccountId } : {}),
  };
}

export function logUnlistedEndpoints(
  harness: CustomProviderHarness,
  endpoints: readonly CustomProviderConfig[],
  catalog: readonly AgentModelOption[],
): void {
  const unlisted = endpoints
    .filter(
      (endpoint) => (endpoint.harness ?? DEFAULT_CUSTOM_PROVIDER_HARNESS) === harness && endpoint.models.length > 0,
    )
    .filter(
      (endpoint) => !catalog.some((option) => option.provider === harness && option.id.startsWith(`${endpoint.id}/`)),
    )
    .map((endpoint) => endpoint.id);
  if (unlisted.length === 0) return;
  logger.warn("The provider lists no model of a saved custom endpoint. Its own config can deny the endpoint id.", {
    provider: harness,
    endpointIds: unlisted,
  });
}

export function workspaceOnlyUnavailable(provider: AgentProvider): boolean {
  return agentProviderDescriptor(provider).workspaceEnforcement === "confined-process" && !canConfineProcesses();
}

export function usageLimitOf(choice: AgentModelChoice): UsageLimitKey {
  return { provider: choice.provider, accountId: agentProviderAccount(choice), model: choice.model };
}

export function stopKey(agentId: string, taskId: string | null): string {
  return taskId === null ? agentId : `${agentId}\u0000${taskId}`;
}

export function localWorkspaceAccess(agent: AgentSummary): { allowOutside: boolean; allowedRoots: readonly string[] } {
  return { allowOutside: !workspaceAccessEnforced(agent), allowedRoots: effectiveAgentFolders(agent) };
}
