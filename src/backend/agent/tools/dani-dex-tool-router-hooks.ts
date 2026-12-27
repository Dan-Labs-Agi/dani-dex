import type { Feedback, SimilarFeedbackIssue } from "@dani-dex/contracts/feedback";
import type { ServerClaim } from "@dani-dex/contracts/hosted-servers";
import type {
  AgentModelChoice,
  AgentModelOption,
  AgentSummary,
  AvatarImageInput,
  CreateAgentInput,
  MacPermissionId,
  McpServerConfig,
  UpdateAgentInput,
} from "@dani-dex/contracts/ipc";
import type { Effect } from "effect";
import type { AgentProvider } from "../../providers/agent-client";
import type { AgentMessageSteer } from "../delivery/sent-delivery";
import type { Persona } from "../persona-definition";
import type { ListedCustomEndpoint, ProviderAccountRows, ProviderStatusRow } from "../providers/model-tools";
import type { ToolOperationFailed } from "./tool-operation";

export type FeedbackSendResult =
  | {
      readonly status: "sent";
      readonly url: string;
      readonly number: number;
      readonly comment: boolean;
    }
  | { readonly status: "signedOut" }
  | { readonly status: "limited"; readonly daily: boolean; readonly retryAfterSeconds: number | null };

export type FeedbackWithdrawResult =
  | { readonly status: "withdrawn" }
  | { readonly status: "signedOut" }
  | { readonly status: "notYours" }
  | { readonly status: "unavailable" }
  | { readonly status: "moved" }
  | { readonly status: "limited"; readonly retryAfterSeconds: number | null };

export interface AgentFeedback {
  signedIn(): boolean;
  similar(title: string): Effect.Effect<SimilarFeedbackIssue[]>;
  send(feedback: Feedback): Effect.Effect<FeedbackSendResult, ToolOperationFailed>;
  withdraw(number: number): Effect.Effect<FeedbackWithdrawResult, ToolOperationFailed>;
}

export interface McpServerOwnerHooks {
  added(mcpServerId: string, personId: string): Effect.Effect<void, { readonly cause: unknown }>;
  removed(mcpServerId: string): Effect.Effect<void, { readonly cause: unknown }>;
}

export interface AgentServerClaims {
  signedIn(): boolean;
  create(): Effect.Effect<ServerClaim, ToolOperationFailed>;
}

export interface DaniDexToolRouterHooks {
  listAgents(): AgentSummary[];
  listModels(): AgentModelOption[];
  hiddenModels?(provider: AgentProvider): ReadonlySet<string> | undefined;
  agentModels(choice: Pick<AgentModelChoice, "provider" | "providerAccountId">): AgentModelOption[];
  providerAccounts: ProviderAccountRows;
  providerStatuses(): readonly ProviderStatusRow[];
  personaRoute(persona: Persona, caller: AgentSummary): Effect.Effect<AgentModelOption, ToolOperationFailed>;
  customEndpoints(): readonly ListedCustomEndpoint[];
  preferredProvider(): AgentProvider;
  createAgent(
    input: CreateAgentInput,
    configure?: (agent: AgentSummary) => Effect.Effect<AgentSummary, ToolOperationFailed>,
  ): Effect.Effect<AgentSummary, ToolOperationFailed>;
  updateAgent(input: UpdateAgentInput, initiatingAgentId: string): Effect.Effect<AgentSummary, ToolOperationFailed>;
  ensureAgentDeletable(agentId: string): Effect.Effect<void, ToolOperationFailed>;
  deleteAgent(agentId: string): Effect.Effect<void, ToolOperationFailed>;
  setAvatar(agentId: string, image: AvatarImageInput | null): Effect.Effect<AgentSummary, ToolOperationFailed>;
  enabledMcpServers(agentId?: string): McpServerConfig[];
  computerUseMissingPermissions?(): readonly MacPermissionId[];
  emitError(code: string, error: unknown, agentId?: string): void;
  redactMcp(text: string): string;
  redactMcpForAgent(text: string): string;
  runsTurn(agentId: string): boolean;
  interrupt(agentId: string, turnId: string, mayStop: () => boolean): Effect.Effect<boolean, ToolOperationFailed>;
  turnActivity(agentId: string, turnId: string | null): { startedAt: number | null; lastEventAt: number | null };
  turnUnfinished(turnId: string): boolean;
  startedTask(turnId: string): void;
  requestNoUpdate(
    agentId: string,
    threadId: string,
    turnId: string,
    channelRun: boolean,
  ): "quiet" | "shown" | "unanswered" | null;
  reportRoutineFailure(agentId: string, turnId: string, reason: string, channelRun: boolean): boolean;
  requestNewChat(agentId: string): void;
  steerAgentMessage(recipientAgentId: string, deliveryId: string): Effect.Effect<AgentMessageSteer>;
  searchWeb(agentId: string, query: string): Effect.Effect<string, ToolOperationFailed>;
  providerVersion(provider: AgentProvider): string | null;
}

export const API_KEY_TOOLS: ReadonlySet<string> = new Set([
  "request_api_key",
  "list_api_keys",
  "remove_api_key",
  "save_api_key",
]);

export const VAULT_ITEM_TOOLS: ReadonlySet<string> = new Set([
  "list_logins",
  "submit_secret",
  "request_takeover",
  "list_vault_items",
  "request_vault_item",
  "save_vault_item",
  "delete_vault_item",
]);

export const AGENT_MEMORY_TOOLS: ReadonlySet<string> = new Set([
  "search_memories",
  "list_memories",
  "set_memory_inclusion",
  "remember",
  "forget_memory",
]);
