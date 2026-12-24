import type { ServerSummary } from "@dani-dex/contracts/ipc";
import type { TeamCurrentCapability } from "@dani-dex/contracts/team-protocol/current";
import type { AppTextKey } from "@dani-dex/i18n";
import {
  AppWindow,
  ArrowLeftRight,
  Bot,
  Brain,
  CalendarClock,
  Download,
  FlaskConical,
  HardDrive,
  History,
  KeyRound,
  Monitor,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smile,
  Sparkles,
  UsersRound,
} from "@dani-dex/ui";
import { serverHasStorage } from "../files/storage-usage";
import {
  activeServerHasProviderSettings,
  remoteUpdateServer,
  serverCanAdminister,
  serverHasAgentDefaults,
  serverSupportsCapability,
} from "./server-capabilities";

export type ServerSettingsSection =
  | "general"
  | "personality"
  | "agents"
  | "memory"
  | "vault"
  | "members"
  | "roles"
  | "audit"
  | "desktop"
  | "storage"
  | "sites"
  | "providers"
  | "updates"
  | "import"
  | "transfer"
  | "routines"
  | "browser-profiles"
  | "experimental";

export const SERVER_SECTIONS = {
  general: { title: "server.settings.generalTitle", description: "server.settings.generalDescription" },
  personality: { title: "server.settings.personalityTitle", description: "server.settings.personalityDescription" },
  agents: { title: "server.settings.agentDefaultsTitle", description: "server.settings.agentsDescription" },
  memory: { title: "server.settings.memoryTitle", description: "server.settings.memoryDescription" },
  vault: { title: "server.settings.vaultTitle", description: "server.settings.vaultDescription" },
  members: { title: "server.settings.membersTitle", description: "server.settings.membersDescription" },
  roles: { title: "server.settings.rolesTitle", description: "server.settings.rolesDescription" },
  audit: { title: "server.settings.auditTitle", description: "server.settings.auditDescription" },
  desktop: { title: "server.settings.desktopTitle", description: "server.settings.desktopDescription" },
  storage: { title: "server.settings.storageTitle", description: "server.settings.storageDescription" },
  sites: { title: "server.settings.hostedSitesTitle", description: "server.settings.hostedSitesDescription" },
  providers: { title: "server.settings.providersTitle", description: "server.settings.providersDescription" },
  updates: { title: "server.settings.updatesTitle", description: "server.settings.updatesDescription" },
  import: { title: "server.settings.importTitle", description: "server.settings.importDescription" },
  transfer: { title: "server.settings.transferTitle", description: "server.settings.transferDescription" },
  routines: { title: "server.settings.routinesTitle", description: "server.settings.routinesDescription" },
  "browser-profiles": { title: "browser.profiles.title", description: "browser.profiles.subtitle" },
  experimental: {
    title: "server.settings.experimentalTitle",
    description: "server.settings.experimentalDescription",
  },
} as const satisfies Record<ServerSettingsSection, { title: AppTextKey; description: AppTextKey }>;

export const SERVER_SECTION_ROWS: Partial<Record<ServerSettingsSection, readonly AppTextKey[]>> = {
  general: [
    "server.settings.name",
    "server.settings.logo",
    "server.settings.remoteChatContent",
    "server.settings.hostKeyTitle",
    "server.settings.leaveTitle",
    "server.settings.removeTitle",
  ],
  agents: [
    "server.settings.timezone",
    "server.settings.turnLimit",
    "server.settings.voiceModel.section",
    "server.settings.agentTaskLimit",
    "server.settings.mediaApprovalAgents",
    "server.settings.mediaApprovalCredits",
    "agentSettings.automation.title",
    "agentSettings.agentNewChat.title",
    "agentSettings.quickAcknowledgement.title",
    "settings.busyMessage.title",
    "settings.commitCoAuthor.sectionTitle",
  ],
  memory: [
    "server.settings.memoryLimit",
    "server.settings.memoryReview",
    "server.settings.skillLearning",
    "server.settings.browsingMemory",
  ],
  members: [
    "server.settings.publish",
    "server.companySignIn.title",
    "server.companySignIn.sso",
    "server.companySignIn.scim",
    "server.ownerTransfer.title",
  ],
  providers: ["provider.settings.accounts", "provider.account.add"],
  storage: ["settings.backgroundProcesses.title"],
  experimental: ["server.settings.experimentalCrm"],
};

export const SERVER_NAV_SECTIONS: ReadonlyArray<{
  value: ServerSettingsSection;
  icon: typeof Settings;
  group?: AppTextKey;
}> = [
  { value: "general", icon: Settings },
  { value: "providers", icon: Sparkles },
  { value: "personality", icon: Smile },
  { value: "agents", icon: Bot, group: "server.settings.group.agents" },
  { value: "memory", icon: Brain, group: "server.settings.group.agents" },
  { value: "vault", icon: KeyRound, group: "server.settings.group.agents" },
  { value: "browser-profiles", icon: AppWindow, group: "server.settings.group.agents" },
  { value: "routines", icon: CalendarClock, group: "server.settings.group.agents" },
  { value: "members", icon: UsersRound, group: "server.settings.group.people" },
  { value: "roles", icon: ShieldCheck, group: "server.settings.group.people" },
  { value: "audit", icon: History, group: "server.settings.group.people" },
  { value: "storage", icon: HardDrive, group: "server.settings.group.server" },
  { value: "updates", icon: RefreshCw, group: "server.settings.group.server" },
  { value: "desktop", icon: Monitor, group: "server.settings.group.server" },
  { value: "import", icon: Download, group: "server.settings.group.server" },
  { value: "transfer", icon: ArrowLeftRight, group: "server.settings.group.server" },
  { value: "experimental", icon: FlaskConical, group: "server.settings.group.server" },
];

export function serverSectionOffered(
  section: ServerSettingsSection,
  server: ServerSummary,
  host: { configured: boolean; platform: "darwin" | "win32" | "linux" | undefined },
): boolean {
  const local = server.kind === "local";
  const may = (...capabilities: readonly TeamCurrentCapability[]) =>
    (local || server.state === "online") && capabilities.some((capability) => serverCanAdminister(server, capability));
  switch (section) {
    case "general":
    case "members":
      return true;
    case "providers":
      return activeServerHasProviderSettings(server);
    case "personality":
      return may("host-personality-v1");
    case "agents":
      return (
        serverHasAgentDefaults(server) ||
        may("host-timezone-v1", "host-turn-limits-v1", "media-approval-credits-v1") ||
        (!local && may("host-voice-model-v1"))
      );
    case "memory":
      return may("agent-memory-limit-v1", "memory-review-v1", "skill-learning-v1", "browsing-memory-v1");
    case "vault":
      return serverCanAdminister(server, "vault-v1");
    case "roles":
      return (!local || host.configured) && may("agent-access-v1");
    case "audit":
      return (!local || host.configured) && may("server-audit-v1");
    case "desktop":
      return local || host.platform === "darwin";
    case "storage":
      return serverHasStorage(server);
    case "sites":
      return serverSupportsCapability(server, "hosted-sites-v1");
    case "updates":
      return remoteUpdateServer(server) !== undefined;
    case "import":
      return serverSupportsCapability(server, "agent-import-v1");
    case "transfer":
      return serverCanAdminister(server, "instance-transfer-v1");
    case "routines":
      return local;
    case "browser-profiles":
      return serverCanAdminister(server, "browser-profiles-v1");
    case "experimental":
      return may("crm-v1");
  }
}
