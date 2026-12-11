import type { FeedbackFacts } from "@openbot/contracts/feedback";
import type {
  AgentAccessLevel,
  AgentModelId,
  AgentSummary,
  BusyMessageMode,
  MacPermissionId,
  McpServerConfig,
  MediaApprovalCreditsSetting,
  PasswordManagerId,
  ResponseStyle,
  SkillLearningMode,
} from "@openbot/contracts/ipc";
import type { Effect } from "effect";
import type { AgentRemovalFailed } from "./agent/agent-removal";
import type { ApprovalAutomationPolicy } from "./agent/approval-automation";
import type { AvatarImageDecoder } from "./agent/avatar-file";
import type { AgentBrowserProfiles } from "./agent/browser-profile-tool";
import type { ChatVisualPreviewHost } from "./agent/chat-visual-preview";
import type { ClientBrowser } from "./agent/client-browser-tools";
import type { SetCommitCoAuthor } from "./agent/commit-co-author-tool";
import type { CreditAsksPerson } from "./agent/credit-media-tools";
import type { AgentHostedSites } from "./agent/hosted-site-coordinator";
import type { ImageFitter } from "./agent/image-reader";
import type { AgentLibraryFolders } from "./agent/library-folder-tools";
import type { GitHubConnectorSource } from "./agent/mcp-gateway";
import type { MarketplaceAppServer } from "./agent/mcp-tools";
import type { ReviewSkill } from "./agent/memory-review-prompt";
import type { AgentFeedback, AgentServerClaims, McpServerOwnerHooks } from "./agent/openbot-tool-router";
import type { ProviderAccountStore } from "./agent/provider-account-store";
import type { AgentClientFactory } from "./agent/provider-runtime";
import type { ScreenCaptureHost } from "./agent/screen-capture";
import type { AgentSidebar } from "./agent/sidebar-tools";
import type { SkillLearner } from "./agent/skill-learning";
import type { SkillRouter } from "./agent/skill-router-service";
import type { LocalSkillTools } from "./agent/skill-tools";
import type { AgentBrowserHost } from "./agent/turn-lifecycle";
import type { VideoReaderHost } from "./agent/video-reader";
import type { WebhookRoutineWriter } from "./agent/webhook-routine-tool";
import type { AgentApiKeys } from "./agent-api-keys";
import type { AgentProvider } from "./agent-client";
import type { AgentTables } from "./agent-data/agent-tables";
import type { AgentLifecycleFailed } from "./agent-service";
import type { AgentStore } from "./agent-store";
import type { BundledProviderExecutables } from "./cli";
import type { CrmHandle } from "./crm/crm";
import type { HostMemory } from "./host-memory";
import type { LinkWallet } from "./link-wallet";
import type { MailboxStore } from "./mailbox-store";
import type { NearWallet } from "./near-wallet";
import type { PasswordVault } from "./password-vault";
import type { ProviderClientContext } from "./provider-drivers";
import type { RoutineFlowTools } from "./routine-flows/routine-flow-tools";
import type { RoutineDueSource } from "./routine-timer";
import type { UserBrowsingLog } from "./user-browsing-log";
import type { VaultItems } from "./vault-items";
import type { CreditMediaGateway } from "./workflows/credit-media";
import type { WorkflowTools } from "./workflows/workflow-tools";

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
  deleteWithRevokedApproval?: (
    agentId: string,
    remove: () => Effect.Effect<void, AgentRemovalFailed>,
  ) => Effect.Effect<void, AgentRemovalFailed>;
  tables?: AgentTables | null;
  developmentDefaults?: boolean;
  computerUseMcpServer?: () => McpServerConfig | null;
  githubConnector?: GitHubConnectorSource | null;
  passwordVault?: PasswordVault | null;
  vaultItems?: VaultItems | null;
  linkWallet?: LinkWallet | null;
  nearWallet?: NearWallet | null;
  agentApiKeys?: AgentApiKeys | null;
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
