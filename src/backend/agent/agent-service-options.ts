import type { ComposioStatus } from "@dani-dex/contracts/composio-apps";
import type { FeedbackFacts } from "@dani-dex/contracts/feedback";
import type {
  AgentAccessLevel,
  AgentEvent,
  AgentModelId,
  AgentReasoningEffort,
  AgentSummary,
  BusyMessageMode,
  MacPermissionId,
  McpServerConfig,
  MediaApprovalCreditsSetting,
  PasswordManagerId,
  ResponseStyle,
  SkillLearningMode,
  UpdateAgentInput,
  VoiceLiveEvent,
} from "@dani-dex/contracts/ipc";
import type { Effect } from "effect";
import type { AgentTables } from "../agent-data/agent-tables";
import type { UserBrowsingLog } from "../browser/user-browsing-log";
import type { CrmHandle } from "../crm/crm";
import type { HostMemory } from "../host-memory";
import type { LinkWallet } from "../link-wallet";
import type { NearWallet } from "../near-wallet";
import type { OperatorChat } from "../operator/operator-chat";
import type { BundledProviderExecutables } from "../process/cli";
import type { AgentProvider } from "../providers/agent-client";
import type { ProviderClientContext } from "../providers/provider-drivers";
import type { RoutineFlowTools } from "../routine-flows/routine-flow-tools";
import type { RoutineDueSource } from "../routines/routine-timer";
import type { AgentStore } from "../stores/agent-store";
import type { MailboxStore } from "../stores/mailbox-store";
import type { PasswordVault } from "../vault/password-vault";
import type { VaultItems } from "../vault/vault-items";
import type { CreditMediaGateway } from "../workflows/credit-media";
import type { WorkflowTools } from "../workflows/workflow-tools";
import type { WorkflowRunEnd } from "../workflows/workflows";
import type { AgentApiKeys } from "./agent-api-keys";
import type { AgentLifecycleFailed } from "./agent-service";
import type { AgentMailKeyStore } from "./agentmail-tools";
import type { AgentBrowserProfiles } from "./browser/browser-profile-tool";
import type { ClientBrowser } from "./browser/client-browser-tools";
import type { ScreenCaptureHost } from "./browser/screen-capture";
import type { ToolUsageSignal } from "./conversation/thread-items";
import type { FailureSignal } from "./failure-signal";
import type { ApprovalAutomationPolicy } from "./goals/approval-automation";
import type { TurnRuns } from "./harness-improvement/turn-capture";
import type { AgentHostedSites } from "./hosting/hosted-site-coordinator";
import type { ChatVisualPreviewHost } from "./media/chat-visual-preview";
import type { ImageFitter } from "./media/image-reader";
import type { VideoReaderHost } from "./media/video-reader";
import type { ReviewSkill } from "./memory/memory-review-prompt";
import type { AgentRemovalFailed } from "./profiles/agent-removal";
import type { AvatarImageDecoder } from "./profiles/avatar-file";
import type { ProviderAccountStore } from "./providers/provider-account-store";
import type { AgentClientFactory } from "./providers/provider-runtime";
import type { WebhookRoutineWriter } from "./routines/webhook-routine-tool";
import type { AgentLibraryFolders } from "./skills/library-folder-tools";
import type { SkillLearner } from "./skills/skill-learning";
import type { SkillRouter } from "./skills/skill-router-service";
import type { LocalSkillTools } from "./skills/skill-tools";
import type { SetCommitCoAuthor } from "./tools/commit-co-author-tool";
import type { CreditAsksPerson, CreditMediaReport } from "./tools/credit-media-tools";
import type { AgentFeedback, AgentServerClaims, McpServerOwnerHooks } from "./tools/dani-dex-tool-router-hooks";
import type { GitHubConnectorSource } from "./tools/mcp-gateway";
import type { MarketplaceAppServer } from "./tools/mcp-tools";
import type { AgentSidebar } from "./tools/sidebar-tools";
import type { AgentBrowserHost } from "./turns/turn-lifecycle";

export interface AgentServiceOptions {
  store: AgentStore;
  mailbox: MailboxStore;
  browser: AgentBrowserHost;
  requestTimeoutMs?: number;
  contextCompactionTimeoutMs?: number;
  cacheExpiryCompactionDelayMs?: number;
  cacheExpiryCompaction?: () => boolean;
  mediaApprovalCredits?: () => MediaApprovalCreditsSetting;
  creditAsks?: {
    muted: (personIds: readonly string[]) => boolean;
    enableAgents: () => Effect.Effect<void, unknown>;
    mute: (person: CreditAsksPerson | null) => Effect.Effect<void, unknown>;
  };
  memoryReviewIdleMs?: number;
  finishCheck?: boolean;
  preferredProvider?: AgentProvider;
  preferredModel?: AgentModelId | null;
  clientFactory?: AgentClientFactory | null;
  bundledExecutables?: BundledProviderExecutables;
  prepareAgentWorkspace?: (agent: AgentSummary) => Effect.Effect<void, AgentLifecycleFailed>;
  hostedSites?: AgentHostedSites | null;
  visualPreview?: ChatVisualPreviewHost | null;
  setCommitCoAuthor?: SetCommitCoAuthor | undefined;
  clearPictureBackground?: ((bytes: Uint8Array) => Uint8Array | null) | undefined;
  screenCapture?: ScreenCaptureHost | null;
  videoReader?: VideoReaderHost | null;
  fitImage?: ImageFitter | null;
  avatarDecoder?: AvatarImageDecoder | null;
  prepareMcpTest?: (config: McpServerConfig) => Effect.Effect<void, unknown>;
  mcpAgentAccess?: (mcpServerId: string, agentId: string | null) => boolean;
  usageReportWorkerPath?: string | null;
  hiddenModels?: (provider: AgentProvider) => ReadonlySet<string> | undefined;
  appConnections?: (apps: readonly string[]) => Promise<ComposioStatus>;
  marketplaceAppServer?: (appId: string) => MarketplaceAppServer | null;
  passwordManagerConnected?: (manager: PasswordManagerId) => boolean;
  feedbackFacts?: FeedbackFacts | null;
  feedback?: AgentFeedback | null;
  serverClaims?: AgentServerClaims | null;
  browserProfiles?: (() => AgentBrowserProfiles | null) | undefined;
  clientBrowser?: ClientBrowser | null;
  crm?: (() => CrmHandle | null) | undefined;
  crmAgentVisibleToMembers?: ((agentId: string) => boolean) | undefined;
  personCanAdminister?: ((personId: string) => boolean) | undefined;
  mcpServerOwners?: McpServerOwnerHooks | undefined;
  sidebarLayout?: AgentSidebar | null;
  libraryFolders?: AgentLibraryFolders | null;
  credentials?: ProviderClientContext;
  offProviders?: readonly AgentProvider[];
  providerAccounts?: ProviderAccountStore;
  saveProviderUse?: (provider: AgentProvider, on: boolean) => Effect.Effect<void, AgentLifecycleFailed>;
  installedCliProviders?: readonly AgentProvider[];
  saveInstalledCliChoice?: (provider: AgentProvider, installed: boolean) => Effect.Effect<void, AgentLifecycleFailed>;
  localSkillTools?: (() => LocalSkillTools) | undefined;
  reviewSkills?: ((agentId: string) => Effect.Effect<readonly ReviewSkill[], unknown>) | undefined;
  skillRouter?: SkillRouter | undefined;
  reviewSkillsFull?: ((agentId: string) => Effect.Effect<boolean, unknown>) | undefined;
  skillLearning?: (() => SkillLearningMode) | undefined;
  userBrowsing?: Pick<UserBrowsingLog, "pending" | "reviewed" | "forgetAgent"> | undefined;
  turnRuns?: TurnRuns | undefined;
  skillLearner?: (() => SkillLearner) | undefined;
  routineFlowTools?: () => RoutineFlowTools;
  workflowTools?: () => WorkflowTools;
  webhookRoutines?: () => WebhookRoutineWriter;
  approvalAutomation?: ApprovalAutomationPolicy | undefined;
  busyMessageMode?: () => BusyMessageMode;
  responseStyle?: () => ResponseStyle;
  agentMemoryLimit?: () => number;
  memoryReviewInterval?: () => number;
  timezone?: () => string;
  chosenTimezone?: () => string | null;
  extraRoutineSources?: () => Iterable<RoutineDueSource>;
  channelPersonAgentLevel?: (personId: string, agentId: string) => AgentAccessLevel;
  channelRemotePerson?: (personId: string) => boolean;
  operatorChat?: OperatorChat | null;
  deleteWithRevokedApproval?: (
    agentId: string,
    remove: () => Effect.Effect<void, AgentRemovalFailed>,
  ) => Effect.Effect<void, AgentRemovalFailed>;
  tables?: AgentTables | null;
  developmentDefaults?: boolean;
  computerUseMcpServer?: (agentId?: string) => McpServerConfig | null;
  githubConnector?: GitHubConnectorSource | null;
  passwordVault?: PasswordVault | null;
  vaultItems?: VaultItems | null;
  linkWallet?: LinkWallet | null;
  nearWallet?: NearWallet | null;
  agentApiKeys?: AgentApiKeys | null;
  agentMailKeys?: AgentMailKeyStore | null;
  hostMemory?: HostMemory | null;
  hostTurnLimits?: { turnLimit(): number | "unlimited" | null; agentTaskLimit(): number };
  hostedStorageGb?: () => number | null;
  agentCursorDrawn?: boolean;
  computerUseOnWayland?: boolean;
  computerUseInputRefused?: () => boolean;
  computerUseForegroundInput?: boolean;
  computerUseMissingPermissions?: () => readonly MacPermissionId[];
  codexIdleSessions?: { releaseAfterMs: number; idleLimit: number };
  creditMedia?: CreditMediaGateway | null;
}

export interface AgentServiceEvents {
  failure: [failure: FailureSignal];
  event: [event: AgentEvent, memberId?: string];
  toolUsage: [usage: ToolUsageSignal];
  workflowRun: [end: WorkflowRunEnd];
  creditMedia: [report: CreditMediaReport];
  liveVoice: [event: VoiceLiveEvent, memberId: string | null];
}

export type AgentUpdate = UpdateAgentInput & {
  ownBrowserSession?: boolean;
  browserProfileId?: string | null;
  additionalFolders?: string[];
  excludedFolders?: string[];
};

export interface WorkflowModelInput {
  provider: AgentProvider | null;
  model: string | null;
  effort: AgentReasoningEffort | null;
}
