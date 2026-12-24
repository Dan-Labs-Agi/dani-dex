import type { ClientAgentSummary } from "@dani-dex/contracts/ipc";
import type { AgentProfile } from "@dani-dex/ui/data";
import { createSignal, onSettled } from "solid-js";
import { fn } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { StoryConversation } from "./conversation-story-support";
import { requireFixture, STORY_AGENT, STORY_AGENTS } from "./fixtures";

const OTHER_AGENT = requireFixture(
  STORY_AGENTS.find((agent) => agent.id !== STORY_AGENT.id),
  "another agent",
);

function EmptyChat(props: { folders: readonly string[]; otherFolders: readonly string[]; width: string }) {
  const [stored, setStored] = createSignal<readonly ClientAgentSummary[]>([]);
  onSettled(() => {
    const { agent } = window.daniDex;
    const stop = agent.onEvent((event) => {
      if (event.type === "agents-changed") setStored(event.agents);
    });
    for (const path of props.folders) void agent.addAgentFolder({ agentId: STORY_AGENT.id, path });
    for (const path of props.otherFolders) void agent.addAgentFolder({ agentId: OTHER_AGENT.id, path });
    return stop;
  });
  const withFolders = (agent: AgentProfile): AgentProfile => ({
    ...agent,
    additionalFolders: stored().find((candidate) => candidate.id === agent.id)?.additionalFolders,
  });
  return (
    <div style={{ width: props.width, "max-width": "100vw", height: "100vh" }}>
      <StoryConversation
        agent={withFolders(STORY_AGENT)}
        agents={STORY_AGENTS.map(withFolders)}
        messages={[]}
        onOpenMarketplaceApp={fn()}
      />
    </div>
  );
}

const meta = {
  title: "Conversation/ComposerFolderStrip",
  component: EmptyChat,
  args: { folders: [], otherFolders: [], width: "760px" },
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
} satisfies Meta<typeof EmptyChat>;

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
