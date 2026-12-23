import type { DaniDexDesktopApi, ServerSummary } from "@dani-dex/contracts/ipc";

interface ServersPort {
  agent: Pick<
    DaniDexDesktopApi["agent"],
    | "getStatus"
    | "listAgents"
    | "listConversationReads"
    | "listHiddenAgents"
    | "listAgentNotificationLevels"
    | "listMcpServers"
    | "listModels"
    | "removeMcpServer"
    | "saveMcpServer"
    | "setMcpServerEnabled"
    | "testMcpServer"
    | "signInMcpServer"
    | "mcpSignInPage"
    | "mcpSignInRelay"
    | "openMcpSignInRelay"
    | "completeMcpSignInRelay"
    | "cancelMcpSignIn"
    | "signOutMcpServer"
    | "listMcpSignIns"
    | "mcpSignInApp"
    | "saveMcpSignInApp"
    | "removeMcpSignInApp"
  >;
  events: DaniDexDesktopApi["events"];
  auth: Pick<DaniDexDesktopApi["auth"], "onEvent">;
  browser: Pick<DaniDexDesktopApi["browser"], "setVisible">;
  hostAdmin: Pick<
    DaniDexDesktopApi["hostAdmin"],
    "cancelUpdate" | "getUpdateStatus" | "restartHost" | "rotateHostKey" | "startUpdate" | "updateIdentity"
  >;
  hostedServers: Pick<
    DaniDexDesktopApi["hostedServers"],
    "list" | "openCheckout" | "openCustomCheckout" | "restart" | "wake"
  >;
  localServers: DaniDexDesktopApi["localServers"];
  host: Pick<
    DaniDexDesktopApi["host"],
    | "configure"
    | "getRemoteControlPolicy"
    | "getStatus"
    | "onEvent"
    | "recheckScreenRecording"
    | "rotateIdentityKey"
    | "setRemoteControlPolicy"
    | "start"
    | "stop"
    | "stopRemoteControl"
    | "updateIdentity"
  >;
  notifications: Pick<DaniDexDesktopApi["notifications"], "onOpened" | "onWorkflowOpened">;
  remoteDesktop: Pick<
    DaniDexDesktopApi["remoteDesktop"],
    "checkSetup" | "connect" | "disconnect" | "list" | "openSetup" | "test"
  >;
  servers: Pick<
    DaniDexDesktopApi["servers"],
    | "getPresenceFor"
    | "join"
    | "list"
    | "onEvent"
    | "onPresence"
    | "refreshIdentity"
    | "remove"
    | "reorder"
    | "retryConnection"
    | "select"
    | "setHidden"
    | "setMuted"
    | "setNotificationLevel"
  >;
}

export function serversPort(): ServersPort {
  return window.daniDex;
}

export type ServerAdminPort = Pick<
  DaniDexDesktopApi["host"],
  "getPresence" | "listMembers" | "listInvites" | "createInvite" | "updateMember" | "removeMember" | "revokeInvite"
>;

export function serverAdminPort(server: Pick<ServerSummary, "id" | "kind">): ServerAdminPort {
  if (server.kind === "local") return window.daniDex.host;
  const serverId = server.id;
  return {
    getPresence: () => window.daniDex.servers.getPresenceFor(serverId),
    listMembers: () => window.daniDex.servers.listMembers(serverId),
    listInvites: () => window.daniDex.servers.listInvites(serverId),
    createInvite: (input) => window.daniDex.servers.createInvite(input, serverId),
    updateMember: (input) => window.daniDex.servers.updateMember(input, serverId),
    removeMember: (memberId) => window.daniDex.servers.removeMember(memberId, serverId),
    revokeInvite: (inviteId) => window.daniDex.servers.revokeInvite(inviteId, serverId),
  };
}

export async function activeServerId(): Promise<string> {
  if (!window.daniDex) return "local";
  return (await window.daniDex.servers.list()).find((item) => item.active)?.id ?? "local";
}
