import type { ComposioApp } from "@dani-dex/contracts/composio-apps";
import {
  AGENT_WELCOME_ITEM_TYPE,
  type ClientAgentSummary,
  CONTEXT_RESET_ITEM_TYPE,
  type ConversationMessage,
} from "@dani-dex/contracts/ipc";
import type { AgentProfile } from "@dani-dex/ui/data";
import { createMemo, createSignal, onSettled } from "solid-js";
import { fn } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { toAgentMessages } from "../src/app-message-projection";
import { StoryConversation } from "./conversation-story-support";
import { requireFixture, STORY_AGENT, STORY_AGENTS, STORY_CONVERSATION_MESSAGES } from "./fixtures";

const OTHER_AGENT = requireFixture(
  STORY_AGENTS.find((agent) => agent.id !== STORY_AGENT.id),
  "another agent",
);

const GREETING_MESSAGES: readonly ConversationMessage[] = [
  {
    id: "greeting-setup",
    turnId: "greeting-turn",
    author: "user",
    source: "user",
    itemType: AGENT_WELCOME_ITEM_TYPE,
    text: "Greet the user.",
    createdAt: "2026-08-19T09:40:00.000Z",
    status: "completed",
  },
  {
    id: "greeting-answer",
    turnId: "greeting-turn",
    author: "assistant",
    source: "assistant",
    text: "Hello, I am Chief. I keep your projects and next steps in order. Send me a message when you are ready.",
    createdAt: "2026-08-19T09:40:05.000Z",
    status: "completed",
  },
];

const NEW_CHAT_MESSAGES: readonly ConversationMessage[] = [
  ...STORY_CONVERSATION_MESSAGES,
  {
    id: "new-chat",
    author: "system",
    source: "system",
    itemType: CONTEXT_RESET_ITEM_TYPE,
    text: "",
    createdAt: "2026-08-19T09:50:00.000Z",
    status: "completed",
  },
];

const storyApp = (slug: string, name: string): ComposioApp => ({ slug, name, category: "productivity", toolCount: 1 });

const APPS: readonly ComposioApp[] = [
  storyApp("gmail", "Gmail"),
  storyApp("github", "GitHub"),
  storyApp("googlecalendar", "Google Calendar"),
  storyApp("notion", "Notion"),
  storyApp("googlesheets", "Google Sheets"),
  storyApp("slack", "Slack"),
  storyApp("no-logo/none", "App without a logo"),
];

interface ChatStartProps {
  connectedApps: readonly string[];
  folders: readonly string[];
  otherFolders: readonly string[];
  width: string;
  messages: readonly ConversationMessage[];
  hasOlder: boolean;
  access: NonNullable<AgentProfile["access"]>;
  menuOpen: boolean;
}

function ChatStart(props: ChatStartProps) {
  let root: HTMLDivElement | undefined;
  const [stored, setStored] = createSignal<readonly ClientAgentSummary[]>([]);
  onSettled(() => {
    window.daniDex.skills.composioApps = async () => [...APPS];
    window.daniDex.skills.composioConnected = async () => [...props.connectedApps];
    const read = requestAnimationFrame(() => window.dispatchEvent(new Event("focus")));
    return () => cancelAnimationFrame(read);
  });
  onSettled(() => {
    const { agent } = window.daniDex;
    const stop = agent.onEvent((event) => {
      if (event.type === "agents-changed") setStored(event.agents);
    });
    for (const path of props.folders) void agent.addAgentFolder({ agentId: STORY_AGENT.id, path });
    for (const path of props.otherFolders) void agent.addAgentFolder({ agentId: OTHER_AGENT.id, path });
    return stop;
  });
  onSettled(() => {
    if (!root || !props.menuOpen) return;
    const openMenu = () => {
      const trigger = root?.querySelector(".composer-folder-trigger");
      if (!trigger) return;
      observer.disconnect();
      trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    };
    const observer = new MutationObserver(openMenu);
    observer.observe(root, { subtree: true, childList: true });
    openMenu();
    return () => observer.disconnect();
  });
  const messages = createMemo(() => toAgentMessages(props.messages, STORY_AGENT.id));
  const withFolders = (agent: AgentProfile): AgentProfile => ({
    ...agent,
    additionalFolders: stored().find((candidate) => candidate.id === agent.id)?.additionalFolders,
  });
  return (
    <div
      ref={(element) => {
        root = element;
      }}
      style={{ width: props.width, "max-width": "100vw", height: "100vh" }}
    >
      <StoryConversation
        agent={{ ...withFolders(STORY_AGENT), access: props.access }}
        agents={STORY_AGENTS.map(withFolders)}
        messages={messages()}
        hasOlder={props.hasOlder}
        onOpenMarketplaceApp={fn()}
      />
    </div>
  );
}

const meta = {
  title: "Conversation/ComposerFolderStrip",
  component: ChatStart,
  args: {
    connectedApps: [],
    folders: [],
    otherFolders: [],
    width: "760px",
    messages: [],
    hasOlder: false,
    access: "workspace",
    menuOpen: false,
  },
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
} satisfies Meta<typeof ChatStart>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NoFolder: Story = {};

export const OneFolder: Story = {
  args: { folders: ["/mock/Projects/Website"], otherFolders: ["/mock/Projects/Invoices"] },
};

export const ManyFolders: Story = {
  args: {
    folders: ["/mock/Projects/Website", "/mock/Archive/Website", "/mock/Drive/Photos (missing)"],
    otherFolders: [
      "/mock/Projects/Invoices",
      "/mock/Projects/Contracts",
      "/mock/Projects/Research",
      "/mock/Projects/Newsletter",
      "/mock/Projects/Customer interviews and notes from the autumn round",
      "/mock/Projects/Website/drafts",
    ],
  },
};

export const Narrow: Story = {
  args: { folders: ["/mock/Projects/Customer interviews and notes from the autumn round"], width: "360px" },
};

export const ThreeAppsConnected: Story = { args: { connectedApps: ["gmail", "notion", "slack"] } };

export const ManyAppsConnected: Story = {
  args: { connectedApps: ["gmail", "github", "googlecalendar", "notion", "googlesheets", "slack"] },
};

export const AppsInNarrowBox: Story = {
  args: { connectedApps: ["gmail", "notion", "slack"], folders: ["/mock/Projects/Website"], width: "420px" },
};

export const AppLogoFails: Story = { args: { connectedApps: ["gmail", "slack", "no-logo/none"] } };

export const OnlyGreeting: Story = { args: { messages: GREETING_MESSAGES } };

export const AfterNewChat: Story = { args: { messages: NEW_CHAT_MESSAGES, hasOlder: true } };

export const FullAccess: Story = {
  args: { otherFolders: ["/mock/Projects/Invoices"], access: "full", menuOpen: true },
};
