import type {
  EventEndpoint,
  IpcEndpointGroup,
  IpcEndpoints,
  RequestEndpoint,
  ScopedRequestEndpoint,
  Untyped,
} from "./ipc-endpoints";

export const IPC_GROUP_PATHS = {
  app: "",
  maintenance: "maintenance",
  providers: "",
  providerRuntimes: "providerRuntimes",
  voice: "voice",
  dynamicIsland: "dynamicIsland",
  browserDock: "browserDock",
  agentDock: "agentDock",
  computerUse: "computerUse",
  macAutomation: "macAutomation",
  backgroundProcesses: "backgroundProcesses",
  skills: "skills",
  customProviders: "customProviders",
  providerDetection: "providerDetection",
  customAgents: "customAgents",
  acpRegistry: "acpRegistry",
  providerAdmin: "providerAdmin",
  messaging: "messaging",
  hostAdmin: "hostAdmin",
  githubConnector: "githubConnector",
  onePasswordConnector: "onePasswordConnector",
  bitwardenConnector: "bitwardenConnector",
  passwordManagers: "passwordManagers",
  linkAccount: "linkAccount",
  nearWallet: "nearWallet",
  vault: "vault",
  hostedSites: "hostedSites",
  routineFeed: "routineFeed",
  workflows: "workflows",
  crm: "crm",
  routineResults: "routineResults",
  billing: "billing",
  referral: "referral",
  credits: "credits",
  license: "license",
  hostedServers: "hostedServers",
  localServers: "localServers",
  marketplaceAgents: "marketplaceAgents",
  agentTemplates: "agentTemplates",
  auth: "auth",
  update: "update",
  notifications: "notifications",
  agent: "agent",
  agentMemories: "agent",
  sharedTables: "agent",
  agentRoutines: "agent",
  channelMemories: "agent",
  channelRoutines: "agent",
  channelFolders: "agent",
  agentAttachments: "agent",
  agentFolders: "agent",
  agentInstructions: "agent",
  attachmentImports: null,
  browser: "browser",
  browserInput: "browser",
  servers: "servers",
  agentAdmin: "agent",
  mcpServers: "agent",
  storage: "storage",
  agentImport: "agentImport",
  instanceTransfer: "instanceTransfer",
  plugins: "plugins",
  marketplace: "marketplace",
  host: "host",
  events: "events",
  remoteDesktop: "remoteDesktop",
  teamBlueprints: "teamBlueprints",
  desktopTeach: "desktopTeach",
  operator: "operator",
} as const satisfies { readonly [Group in keyof IpcEndpoints]: string | null };

export type IpcGroupName = keyof IpcEndpoints;
type IpcGroupPaths = typeof IPC_GROUP_PATHS;

type OptionalArgs<Payload> = [Payload] extends [undefined]
  ? []
  : undefined extends Payload
    ? [input?: Exclude<Payload, undefined>]
    : [input: Payload];

type ServerArgs<Server> = [Server] extends ["required"] ? [serverId: string] : [serverId?: string];

type ScopedArgs<Inner, Server> = [Inner] extends [null]
  ? ServerArgs<Server>
  : [...OptionalArgs<Inner>, ...ServerArgs<Server>];

export type Invoke<Endpoint> =
  Endpoint extends ScopedRequestEndpoint<string, infer Inner, infer Result, infer Server>
    ? (...args: ScopedArgs<Inner, Server>) => Promise<Result>
    : Endpoint extends RequestEndpoint<string, infer Payload, infer Result>
      ? [Payload] extends [Untyped]
        ? never
        : (...args: OptionalArgs<Payload>) => Promise<Result>
      : never;

export type Subscribe<Endpoint> =
  Endpoint extends EventEndpoint<string, infer Payload>
    ? (listener: [Payload] extends [undefined] ? () => void : (payload: Payload) => void) => () => void
    : never;

type MethodName<Key extends string, Endpoint> = Endpoint extends EventEndpoint ? `on${Capitalize<Key>}` : Key;

export type GroupApi<Group extends IpcEndpointGroup> = {
  -readonly [Key in keyof Group & string as MethodName<Key, Group[Key]>]: Group[Key] extends EventEndpoint
    ? Subscribe<Group[Key]>
    : Invoke<Group[Key]>;
};

type GroupsAt<Path extends string> = {
  [Group in IpcGroupName]: IpcGroupPaths[Group] extends Path ? Group : never;
}[IpcGroupName];

type UnionToIntersection<Union> = (Union extends unknown ? (value: Union) => void : never) extends (
  value: infer Intersection,
) => void
  ? Intersection
  : never;

type GroupApis<Group extends IpcGroupName> = Group extends IpcGroupName ? GroupApi<IpcEndpoints[Group]> : never;

export type PathApi<Path extends string> = UnionToIntersection<GroupApis<GroupsAt<Path>>>;

type NestedPath = Exclude<IpcGroupPaths[IpcGroupName], "" | null>;

export type BridgedDesktopApi = PathApi<""> & { [Path in NestedPath]: PathApi<Path> };
