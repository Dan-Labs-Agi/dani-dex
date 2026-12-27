import type {
  AddedAgent,
  ClientAgentSummary,
  InstalledSkill,
  MacAutomationTarget,
  MarketplaceAgentDetail,
  MarketplaceAgentQuery,
  MarketplaceSkillDetail,
  MarketplaceSkillQuery,
  MarketplaceSkillSummary,
  McpServerConfig,
  McpSignInRelayPage,
  McpSignInState,
  McpTestResult,
} from "@dani-dex/contracts/ipc";
import { isGithubSkillId } from "@dani-dex/contracts/ipc";
import type { McpConnectFlow } from "@dani-dex/contracts/mcp-connect-flows";
import type { InstallTeamBlueprintResult } from "@dani-dex/contracts/team-blueprint";
import type { BrowserViewRuntime } from "@dani-dex/ui/features/browser/BrowserLiveView";
import type { MarketplaceAppsBlock } from "@dani-dex/ui/features/marketplace/marketplace-model";
import type { McpConnectSubject } from "@dani-dex/ui/features/settings/McpConnectShell";
import type {
  MarketplacePluginDetail,
  MarketplacePluginPrompt,
} from "@dani-dex/ui/features/settings/marketplace-plugins";
import type { ConnectorRegistry } from "../connectors/connector-registry";
import type { MarketplaceCalls } from "./marketplace-calls";
import type { HeldRemoval } from "./marketplace-skill-removals";

export type MarketplaceAgentRow = Pick<
  ClientAgentSummary,
  "id" | "name" | "title" | "avatarSeed" | "avatarHue" | "avatarUrl"
> & {
  marketplaceSource?: ClientAgentSummary["marketplaceSource"];
};

export type LinkedListing =
  | { kind: "agent"; detail: MarketplaceAgentDetail }
  | { kind: "skill"; skill: MarketplaceSkillSummary };

export interface MarketplaceControllerProps {
  open: boolean;
  agents: readonly MarketplaceAgentRow[];
  activeAgentId: string;
  onOpenChange: (open: boolean) => void;
  onTrySkill?: ((agentId: string, skill: MarketplaceSkillDetail) => void) | undefined;
  onCreateSkill?: ((agentId: string) => void) | undefined;
  onAgentInstalled?: ((agent: AddedAgent, serverId?: string) => void | Promise<void>) | undefined;
  onTeamInstalled?: ((team: InstallTeamBlueprintResult) => void) | undefined;
  personaServerId?: string | undefined;
  plugins?: readonly MarketplacePluginDetail[] | undefined;
  pluginServerId?: string | undefined;
  pluginsBlocked?: MarketplaceAppsBlock | undefined;
  pluginHostName?: string | undefined;
  pluginSignInRelay?: boolean | undefined;
  pluginHostView?: { runtime: BrowserViewRuntime; clipboard: boolean } | undefined;
  pluginAccounts?: boolean | undefined;
  pluginAccess?: boolean | undefined;
  hostServerId?: string | undefined;
  agentServerId?: string | undefined;
  agentUpdateServerId?: string | undefined;
  xApp?: boolean | undefined;
  githubSkills?: boolean | undefined;
  onRunPluginPrompt?: ((agentId: string, prompt: MarketplacePluginPrompt) => void) | undefined;
  connectors?: ConnectorRegistry | undefined;
  calls?: MarketplaceCalls | undefined;
  macOS?: boolean | undefined;
  macAppsUnavailable?: boolean | undefined;
  pluginSignInApp?: boolean | undefined;
  mcpToolRuntimeNote?: string | null | undefined;
  mcpSignInRequest?: string | null | undefined;
  onMcpSignInRequestHandled?: (() => void) | undefined;
  onMcpSignIns?: ((serverId: string, states: Readonly<Record<string, McpSignInState>>) => void) | undefined;
}

export interface PendingConnect {
  subject: McpConnectSubject;
  flows: readonly [McpConnectFlow, ...McpConnectFlow[]];
  signIn?: () => Promise<McpTestResult>;
  settle: (config: McpServerConfig | null) => void;
}

export interface PendingServerReplace {
  server: string;
  app: string;
  settle: (confirmed: boolean) => void;
}

export interface PendingAgentUpdate {
  agentName: string;
  changed: readonly { skillId: string; name: string }[];
  othersCount: number;
  settle: (replaceSkillIds: string[] | null) => void;
}

export interface ChangeRemoval {
  agentId: string;
  modified: boolean;
  removal: HeldRemoval;
}

export function takesUpdate(skill: InstalledSkill): boolean {
  return (
    skill.state === "update-available" ||
    skill.state === "installed" ||
    (skill.state === "modified" && skill.availableVersion > skill.installedVersion)
  );
}

export function agentQuery({
  query,
  category,
  featured,
  verified,
  sort,
  cursor,
  limit,
}: MarketplaceSkillQuery): MarketplaceAgentQuery {
  return {
    query,
    cursor,
    ...(category ? { category } : {}),
    ...(featured === undefined ? {} : { featured }),
    ...(verified === undefined ? {} : { verified }),
    ...(sort === "installs" ? { sort } : {}),
    ...(limit === undefined ? {} : { limit }),
  };
}

export const MAC_AUTOMATION_APP_NAME = {
  calendar: "marketplace.app.automation.app.calendar",
  contacts: "marketplace.app.automation.app.contacts",
  mail: "marketplace.app.automation.app.mail",
  notes: "marketplace.app.automation.app.notes",
  reminders: "marketplace.app.automation.app.reminders",
  messages: "marketplace.app.automation.app.messages",
  safari: "marketplace.app.automation.app.safari",
} as const satisfies Record<MacAutomationTarget, string>;

export const SIGN_IN_RELAY_POLL_MS = 1_000;
export const GITHUB_READ_KEPT_MS = 5 * 60_000;

export interface MarketplaceSignInRelayState {
  url: string;
  page: McpSignInRelayPage;
}

export interface AddedRecord {
  agent: AddedAgent;
  serverId: string | undefined;
}

export const skillSlug = (id: string) => (isGithubSkillId(id) ? "github" : id);
