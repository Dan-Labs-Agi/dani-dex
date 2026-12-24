import type { AgentEvent, AgentProviderId, AgentTask, WorkflowNode } from "@dani-dex/contracts/ipc";
import type { ServerView } from "@dani-dex/ui/features/servers/ServerMenu";
import { onCleanup } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { App } from "../src/App";
import type { SidebarForm } from "../src/layout";
import {
  LAST_LOOK_STORAGE_KEY,
  LEFT_PANEL_CLOSED_STORAGE_KEY,
  LEFT_PANEL_COLLAPSED_STORAGE_KEY,
  SERVER_VIEW_STORAGE_KEY,
  SIDEBAR_FORM_STORAGE_KEY,
} from "../src/layout-constants";
import { DaniDexPlayground } from "../src/preview/DaniDexPlayground";
import { landingRuntimeSnapshot } from "../src/preview/landing-fixtures";
import { createMockDaniDex, type MockDaniDexControls, type MockDaniDexOptions } from "../src/preview/mock-dani-dex";
import {
  requireFixture,
  STORY_AGENT_STATUS,
  STORY_AGENT_SUMMARIES,
  STORY_APP_INFO,
  STORY_MODELS,
  STORY_SERVERS,
} from "./fixtures";
import { PrototypeApp } from "./prototype-support";

const [storyLocalServer, storyRemoteServer] = STORY_SERVERS;
if (!storyLocalServer || !storyRemoteServer) throw new Error("Story server fixtures need a local and a remote server.");

const meta = {
  title: "App",
  component: App,
  parameters: {
    layout: "fullscreen",
  },
} satisfies Meta<typeof App>;

export default meta;
type Story = StoryObj<typeof meta>;

function useStoredLayoutValue(key: string, value: string): void {
  const previous = window.localStorage.getItem(key);
  window.localStorage.setItem(key, value);
  onCleanup(() => {
    if (previous === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, previous);
  });
}

function SidebarStatePlayground(props: { compact: boolean; serverView?: ServerView; options?: MockDaniDexOptions }) {
  useStoredLayoutValue(LEFT_PANEL_COLLAPSED_STORAGE_KEY, props.compact ? "true" : "false");
  if (props.compact) useStoredLayoutValue(SIDEBAR_FORM_STORAGE_KEY, "rail");
  if (props.serverView) useStoredLayoutValue(SERVER_VIEW_STORAGE_KEY, props.serverView);
  return <DaniDexPlayground options={props.options} />;
}

export const Playground: Story = {
  render: () => <DaniDexPlayground />,
};

export const ExpandedSidebar: Story = {
  render: () => <SidebarStatePlayground compact={false} />,
};

export const ServerRailView: Story = {
  render: () => <SidebarStatePlayground compact={false} serverView="rail" />,
};

const LINUX_APP_INFO = { ...STORY_APP_INFO, platform: "linux" } as const;

function SidebarFormPlayground(props: {
  form: SidebarForm;
  closed?: boolean;
  serverView?: ServerView;
  options?: MockDaniDexOptions;
  setup?: (mock: MockDaniDexControls) => void;
}) {
  useStoredLayoutValue(SIDEBAR_FORM_STORAGE_KEY, props.form);
  useStoredLayoutValue(LEFT_PANEL_CLOSED_STORAGE_KEY, String(props.closed === true));
  useStoredLayoutValue(LEFT_PANEL_COLLAPSED_STORAGE_KEY, "false");
  useStoredLayoutValue(SERVER_VIEW_STORAGE_KEY, props.serverView ?? "menu");
  return <PrototypeApp options={{ appInfo: LINUX_APP_INFO, ...props.options }} setup={props.setup} />;
}

export const OneSidebar: Story = {
  render: () => <SidebarFormPlayground form="one" />,
};

export const OneSidebarClosed: Story = {
  render: () => <SidebarFormPlayground form="one" closed />,
};

export const OneSidebarServerList: Story = {
  render: () => <SidebarFormPlayground form="one" serverView="rail" />,
};

export const OneSidebarMac: Story = {
  render: () => <SidebarFormPlayground form="one" options={{ appInfo: STORY_APP_INFO }} />,
};

export const OneSidebarMacClosed: Story = {
  render: () => <SidebarFormPlayground form="one" closed options={{ appInfo: STORY_APP_INFO }} />,
};

export const IconRailAndList: Story = {
  render: () => <SidebarFormPlayground form="rail" />,
};

const AWAY_MS = 2 * 60 * 60_000;
const workingServerId = storyLocalServer.id;

function WorkingAgentsPlayground(props: { form: SidebarForm; closed?: boolean }) {
  useStoredLayoutValue(
    LAST_LOOK_STORAGE_KEY,
    JSON.stringify({ seenAt: Date.now() - AWAY_MS, servers: { [workingServerId]: { known: [] } } }),
  );
  return (
    <SidebarFormPlayground
      form={props.form}
      closed={props.closed === true}
      options={{
        runtimeSnapshot: {
          ...landingRuntimeSnapshot(STORY_AGENT_SUMMARIES, {}),
          activeTurns: [{ agentId: "sales", threadId: "thread-sales", turnId: "turn-sales" }],
          failedTurns: [{ agentId: "research", turnId: "turn-research" }],
          pendingApprovals: [
            {
              requestId: "approval-chief",
              agentId: "chief",
              threadId: "thread-chief",
              turnId: "turn-chief",
              kind: "command",
              command: "ls -la invoices/2026-q3",
              cwd: "~/work/finance",
              reason: null,
              grantRoot: null,
              permissions: null,
              truncated: false,
            },
          ],
        },
      }}
    />
  );
}

export const OneSidebarWithWork: Story = {
  render: () => <WorkingAgentsPlayground form="one" />,
};

export const OneSidebarWithWorkClosed: Story = {
  render: () => <WorkingAgentsPlayground form="one" closed />,
};

export const IconRailAndListWithWork: Story = {
  render: () => <WorkingAgentsPlayground form="rail" />,
};

const storyResearch = requireFixture(
  STORY_AGENT_SUMMARIES.find((agent) => agent.id === "research"),
  "Research",
);

const calmAgents: NonNullable<MockDaniDexOptions["agents"]> = [
  ...STORY_AGENT_SUMMARIES,
  {
    ...storyResearch,
    id: "ops",
    name: "Ops",
    title: "Operations",
    description: "Keeps the servers and the bills in order.",
    threadId: "thread-ops",
    workspacePath: "/mock/dani-dex/Agents/ops",
    preview: "The backup of last night is complete.",
    avatarSeed: "ops",
    avatarHue: 30,
  },
];

const manyAgents: MockDaniDexOptions["agents"] = Array.from({ length: 36 }, (_, index) => ({
  ...storyResearch,
  id: `agent-${index + 1}`,
  name: `Agent ${index + 1}`,
  threadId: `thread-agent-${index + 1}`,
  workspacePath: `/mock/dani-dex/Agents/agent-${index + 1}`,
  avatarSeed: `agent-${index + 1}`,
}));

function chiefThread(id: string, title: string, hours: number): AgentTask {
  const at = new Date(Date.now() - hours * 60 * 60_000).toISOString();
  return {
    id,
    agentId: "chief",
    threadId: `${id}-thread`,
    origin: "user",
    title,
    state: "idle",
    outcome: null,
    hold: null,
    activeTurnId: null,
    progress: null,
    error: null,
    queuedMessages: [],
    createdAt: at,
    updatedAt: at,
    closedAt: null,
  };
}

const chiefThreads = {
  chief: [
    chiefThread("release-notes", "Release notes plan", 1),
    chiefThread("launch-milestones", "Launch milestones", 5),
    chiefThread("pricing-check", "Pricing page check", 26),
  ],
};

function CalmSidebarPlayground(props: { live?: boolean; options?: MockDaniDexOptions }) {
  const live = props.live === true;
  useStoredLayoutValue(
    LAST_LOOK_STORAGE_KEY,
    JSON.stringify({
      seenAt: Date.now() - (live ? AWAY_MS : 0),
      servers: { [workingServerId]: { known: [] } },
    }),
  );
  return (
    <SidebarFormPlayground
      form="one"
      setup={(mock) => void mock.api.agent.setSidebarPins({ items: [{ kind: "agent", id: "chief" }] })}
      options={{
        agents: live ? calmAgents : STORY_AGENT_SUMMARIES,
        tasks: chiefThreads,
        ...(live
          ? {
              taskUnread: { "release-notes": 1 },
              conversationReads: {
                sales: { unreadCount: 1, firstUnreadMessageId: null, throughMessageId: null },
              },
              runtimeSnapshot: {
                ...landingRuntimeSnapshot(calmAgents, {}),
                activeTurns: [{ agentId: "research", threadId: "thread-research", turnId: "turn-research" }],
                failedTurns: [{ agentId: "ops", turnId: "turn-ops-old" }],
                pendingPrompts: [
                  {
                    requestId: "ops-question",
                    agentId: "ops",
                    threadId: "thread-ops",
                    turnId: "turn-ops",
                    questions: [
                      {
                        id: "window",
                        header: "Window",
                        question: "When can I restart the server?",
                        isSecret: false,
                        options: [
                          { label: "Tonight", description: "After 22:00." },
                          { label: "Sunday", description: "In the morning." },
                        ],
                      },
                    ],
                  },
                ],
              },
            }
          : {}),
        ...props.options,
      }}
    />
  );
}

export const OneSidebarLive: Story = {
  render: () => <CalmSidebarPlayground live />,
};

export const OneSidebarQuiet: Story = {
  render: () => <CalmSidebarPlayground />,
};

export const OneSidebarSmallWindow: Story = {
  render: () => <CalmSidebarPlayground live />,
  parameters: {
    viewport: { options: { small: { name: "960 x 640", styles: { width: "960px", height: "640px" } } } },
  },
  globals: { viewport: { value: "small", isRotated: false } },
};

export const OneSidebarLongList: Story = {
  render: () => <CalmSidebarPlayground options={{ agents: [...STORY_AGENT_SUMMARIES, ...(manyAgents ?? [])] }} />,
};

export const OneSidebarLight: Story = {
  render: () => <CalmSidebarPlayground live />,
  globals: { colorScheme: "light" },
};

export const OneSidebarRightToLeft: Story = {
  render: () => <CalmSidebarPlayground live options={{ languagePreference: { language: "ar" } }} />,
};

const SLOW_REMOTE_LOAD_MS = 15_000;

function SlowRemotePlayground() {
  useStoredLayoutValue(LEFT_PANEL_COLLAPSED_STORAGE_KEY, "false");
  useStoredLayoutValue(SERVER_VIEW_STORAGE_KEY, "rail");
  return (
    <DaniDexPlayground
      dependencies={{
        createMock: (options) => {
          const mock = createMockDaniDex(options);
          const listAgents = mock.api.agent.listAgents;
          mock.api.agent.listAgents = async (serverId) => {
            if (serverId === storyRemoteServer?.id)
              await new Promise((resolve) => setTimeout(resolve, SLOW_REMOTE_LOAD_MS));
            return listAgents(serverId);
          };
          return mock;
        },
        renderApp: () => <App />,
      }}
    />
  );
}

export const SlowRemoteServer: Story = {
  render: () => <SlowRemotePlayground />,
};

export const CompactSidebar: Story = {
  render: () => <SidebarStatePlayground compact={true} />,
};

export const LinuxWindow: Story = {
  render: () => (
    <SidebarStatePlayground compact={false} options={{ appInfo: { ...STORY_APP_INFO, platform: "linux" } }} />
  ),
};

export const SettingsOverChat: Story = {
  render: () => (
    <PrototypeApp
      setup={(mock) => {
        mock.api.onOpenSettings = (listener) => {
          const frame = window.requestAnimationFrame(() => listener());
          return () => window.cancelAnimationFrame(frame);
        };
      }}
    />
  ),
};

function mediaStep(id: string, column: number, fields: WorkflowNode["fields"]): WorkflowNode {
  return { kind: "image", id, at: { x: column * 460, y: 0 }, fields };
}

export const CanvasMediaSteps: Story = {
  render: () => (
    <SidebarStatePlayground
      compact={false}
      options={{
        workflows: [
          {
            id: "launch-media",
            title: "Launch media",
            graph: {
              nodes: [
                mediaStep("poster", 0, {
                  media: "image",
                  model: "higgsfield-gpt_image_2_6",
                  prompt: "The product box on a white table, soft light, no text",
                  aspect: "4:3",
                }),
                mediaStep("teaser", 1, {
                  media: "video",
                  model: "higgsfield-seedance_2_0",
                  prompt: "A slow push-in on the product window at dusk, soft city sounds",
                  aspect: "21:9",
                  duration: 7,
                  resolution: "720p",
                }),
                mediaStep("clip", 2, {
                  media: "video",
                  model: "sunra-veo-3.1",
                  prompt: "A hand opens the box; the camera follows the lid",
                  aspect: "16:9",
                }),
                mediaStep("unboxing", 3, {
                  media: "video",
                  model: "higgsfield-kling4_0",
                  prompt: "The product turns slowly on a stand; the light moves across it",
                  aspect: "16:9",
                  duration: 12,
                }),
                mediaStep("banner", 4, {
                  media: "image",
                  model: "sunra-nano-banana-pro",
                  prompt: "A wide banner of the product on a city street at night",
                  aspect: "16:9",
                }),
              ],
              edges: [
                { id: "poster>teaser:image", from: "poster", to: "teaser", type: "image" },
                { id: "clip>unboxing:file", from: "clip", to: "unboxing", type: "file" },
              ],
              strokes: [],
            },
          },
        ],
      }}
    />
  ),
};

export const EmptyWorkspace: Story = {
  render: () => (
    <DaniDexPlayground
      options={{
        agents: [],
        servers: STORY_SERVERS.filter((server) => server.kind === "local"),
        presence: { serverId: "local", updatedAt: "2026-08-24T12:00:00.000Z", members: [] },
        directThreads: [],
        teamMembers: [],
        browserTabs: [],
        remoteDesktopSessions: [],
      }}
    />
  ),
};

export const IncompatibleRemoteHost: Story = {
  render: () => (
    <DaniDexPlayground
      options={{
        servers: [
          { ...storyLocalServer, active: false },
          {
            ...storyRemoteServer,
            active: true,
            state: "incompatible",
            compatibility: {
              localAppVersion: "44.0.0",
              hostAppVersion: "42.0.0",
              localProtocol: { minimum: 2, maximum: 2 },
              hostProtocol: { minimum: 1, maximum: 1 },
              negotiatedProtocol: null,
              capabilities: [],
            },
            issue: {
              code: "host_update_required",
              message: "Update dani-dex on the host.",
              retryable: true,
            },
          },
        ],
      }}
    />
  ),
};

export const DifferentRemoteVersions: Story = {
  render: () => (
    <DaniDexPlayground
      options={{
        servers: [
          { ...storyLocalServer, active: false },
          {
            ...storyRemoteServer,
            active: true,
            compatibility: {
              localAppVersion: "44.0.0",
              hostAppVersion: "43.0.0",
              localProtocol: { minimum: 1, maximum: 1 },
              hostProtocol: { minimum: 1, maximum: 1 },
              negotiatedProtocol: 1,
              capabilities: [
                "agent-runtime-snapshots",
                "browser-control",
                "conversation-pagination",
                "direct-messages",
                "remote-desktop",
                "sidebar-layout",
              ],
            },
            connectionSequence: 1,
          },
        ],
      }}
    />
  ),
};

export const RemoteHostUpdate: Story = {
  render: () => (
    <DaniDexPlayground
      options={{
        servers: [
          storyLocalServer,
          {
            ...storyRemoteServer,
            active: false,
            compatibility: {
              localAppVersion: "0.24.0",
              hostAppVersion: "0.23.0",
              localProtocol: { minimum: 1, maximum: 1 },
              hostProtocol: { minimum: 1, maximum: 1 },
              negotiatedProtocol: 1,
              capabilities: ["host-admin-v1", "host-update-v1", "host-release-v1", "sidebar-layout"],
            },
            connectionSequence: 1,
          },
        ],
      }}
    />
  ),
};

export const Onboarding: Story = {
  render: () => (
    <DaniDexPlayground options={{ setupState: { completed: false, preferredProvider: null, preferredModel: null } }} />
  ),
};

export const SignedOut: Story = {
  render: () => <DaniDexPlayground options={{ authState: { status: "signed_out" } }} />,
};

export const AgentStarting: Story = {
  render: () => (
    <DaniDexPlayground
      options={{
        agentStatus: {
          ...STORY_AGENT_STATUS,
          phase: "starting",
          message: "Starting local agent CLIs…",
        },
        agents: STORY_AGENT_SUMMARIES.slice(0, 1),
      }}
    />
  ),
};

export const ProviderSignInRequired: Story = {
  render: () => (
    <DaniDexPlayground
      options={{
        agentStatus: {
          ...STORY_AGENT_STATUS,
          auth: { kind: "signed-out" },
          providers: STORY_AGENT_STATUS.providers?.map((provider) =>
            provider.id === "codex"
              ? {
                  ...provider,
                  state: "sign-in-required" as const,
                  email: null,
                  message: "Connect ChatGPT to continue.",
                }
              : provider,
          ),
        },
      }}
    />
  ),
};

function onlyClaudeOnWindows(preferredProvider: AgentProviderId): Story {
  return {
    render: () => (
      <DaniDexPlayground
        options={{
          appInfo: { ...STORY_APP_INFO, platform: "win32" },
          setupState: { completed: true, preferredProvider, preferredModel: null },
          agents: [],
          servers: STORY_SERVERS.filter((server) => server.kind === "local"),
          directThreads: [],
          agentStatus: {
            ...STORY_AGENT_STATUS,
            auth: { kind: "signed-out" },
            providers: [
              { id: "dani", state: "not-installed", version: null, message: null },
              ...(STORY_AGENT_STATUS.providers ?? []).map((provider) =>
                provider.id === "codex" ? { ...provider, state: "not-installed" as const, email: null } : provider,
              ),
            ],
          },
          models: STORY_MODELS.filter((model) => model.provider === "codex" || model.provider === "claude"),
          customProviders: [
            { id: "dani-free", name: "Dani", baseUrl: "http://127.0.0.1:1/v1", hasApiKey: false, models: [] },
          ],
        }}
      />
    ),
  };
}

export const OnlyClaudeOnWindows = onlyClaudeOnWindows("dani");

export const SavedAccountNotInstalled = onlyClaudeOnWindows("codex");

const STORY_WAITING_EVENTS: AgentEvent[] = [
  {
    type: "prompt",
    requestId: "story-question",
    agentId: "research",
    threadId: "thread-research",
    turnId: "turn-research-wait",
    questions: [
      {
        id: "region",
        header: "Region",
        question: "Which region should we launch in first?",
        isSecret: false,
        options: [
          { label: "EU", description: "Start with the EU store." },
          { label: "US", description: "Start with the US store." },
        ],
      },
    ],
  },
  {
    type: "approval",
    approval: {
      requestId: "story-approval",
      agentId: "chief",
      threadId: "thread-chief",
      turnId: "turn-chief-wait",
      kind: "command",
      command: "bun run release:publish",
      cwd: null,
      reason: null,
      grantRoot: null,
      permissions: null,
    },
  },
  {
    type: "browser-takeover-requested",
    request: {
      requestId: "story-takeover",
      agentId: "sales",
      threadId: "thread-sales",
      turnId: "turn-sales-wait",
      tabId: "story-tab",
    },
  },
];

function WaitingForInputPlayground(props: { compact: boolean }) {
  useStoredLayoutValue(LEFT_PANEL_COLLAPSED_STORAGE_KEY, props.compact ? "true" : "false");
  if (props.compact) useStoredLayoutValue(SIDEBAR_FORM_STORAGE_KEY, "rail");
  return (
    <DaniDexPlayground
      dependencies={{
        createMock: (options) => {
          const mock = createMockDaniDex(options);
          const subscribe = mock.api.agent.onEvent;
          mock.api.agent.onEvent = (listener) => {
            const unsubscribe = subscribe(listener);
            queueMicrotask(() => {
              for (const event of STORY_WAITING_EVENTS) mock.emitAgentEvent(event);
            });
            return unsubscribe;
          };
          return mock;
        },
        renderApp: () => <App />,
      }}
    />
  );
}

export const AgentsWaitingForInput: Story = {
  render: () => <WaitingForInputPlayground compact={false} />,
};

export const CompactAgentsWaitingForInput: Story = {
  render: () => <WaitingForInputPlayground compact />,
};

function paywallServers(role: "owner" | "member"): MockDaniDexOptions {
  if (!storyLocalServer || !storyRemoteServer) return {};
  return {
    servers: [
      { ...storyLocalServer, active: false },
      {
        ...storyRemoteServer,
        active: true,
        role,
        paymentRequired: true,
        ...(role === "owner"
          ? {
              customPlan: {
                name: "Business",
                amount: 89_000,
                currency: "eur",
                interval: "month",
                vcpu: 16,
                memoryGb: 64,
                storageGb: 500,
                personalizedSupport: true,
              },
            }
          : {}),
      },
    ],
    agents: [],
  };
}

export const CustomServerPaywall: Story = {
  render: () => <SidebarStatePlayground compact={false} serverView="menu" options={paywallServers("owner")} />,
};

export const CustomServerPaywallMember: Story = {
  render: () => <SidebarStatePlayground compact={false} serverView="menu" options={paywallServers("member")} />,
};
