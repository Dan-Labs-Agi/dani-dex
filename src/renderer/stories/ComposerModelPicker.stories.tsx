import type { AgentContextState, AgentMode, AgentPendingRuntime } from "@dani-dex/contracts/ipc";
import type { AgentProfile } from "@dani-dex/ui/data";
import { ComposerModeConfirm } from "@dani-dex/ui/features/conversation/ComposerModeMenu";
import { createMemo, createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { StoryConversation } from "./conversation-story-support";
import { requireFixture, STORY_AGENT, STORY_AGENTS } from "./fixtures";

const THREAD_ID = "story-composer-thread";
const CONTEXT_STATE: Omit<AgentContextState, "agentId"> = {
  threadId: THREAD_ID,
  usage: { usedTokens: 168_400, windowTokens: 272_000, autoCompactAt: 0.8, nativeManaged: false },
  compaction: null,
};

function Composer(props: {
  width: string;
  height: string;
  mode: AgentMode;
  agent?: AgentProfile | undefined;
  pendingRuntime?: AgentPendingRuntime | undefined;
  recordingSeconds?: number | undefined;
}) {
  const [mode, setMode] = createSignal(() => props.mode);
  const agent = createMemo(() => ({
    ...(props.agent ?? STORY_AGENT),
    threadId: THREAD_ID,
    ...(props.pendingRuntime ? { pendingRuntime: props.pendingRuntime } : {}),
  }));
  return (
    <section style={{ width: props.width, height: props.height, "max-width": "100vw", overflow: "hidden" }}>
      <StoryConversation
        agent={agent()}
        activeTurnId={props.pendingRuntime ? "story-running-turn" : null}
        agentMode={mode()}
        onUpdateAgentPermissions={async (input) => {
          if (input.mode) setMode(input.mode);
        }}
        contextState={{ ...CONTEXT_STATE, agentId: agent().id }}
        recordingSeconds={props.recordingSeconds}
      />
    </section>
  );
}

const CHAT_WINDOW = { width: "380px", height: "480px" };
const SIDE_PANEL = { width: "360px", height: "720px" };
const FIVE_MODES = requireFixture(STORY_AGENTS[1], "Claude story agent");
const NEXT_MODEL: AgentPendingRuntime = {
  provider: "codex",
  model: "gpt-5.6-terra",
  reasoningEffort: STORY_AGENT.reasoningEffort,
};

const meta = {
  title: "Conversation/ComposerModelPicker",
  component: Composer,
  args: { width: "760px", height: "720px", mode: "ask" },
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
} satisfies Meta<typeof Composer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const FiveModes: Story = { args: { agent: FIVE_MODES } };
export const FiveModesPlan: Story = { args: { agent: FIVE_MODES, mode: "plan" } };
export const FiveModesApproveForMe: Story = { args: { agent: FIVE_MODES, mode: "auto" } };
export const FiveModesYolo: Story = { args: { agent: FIVE_MODES, mode: "yolo" } };
export const FiveModesFullAccess: Story = { args: { agent: FIVE_MODES, mode: "bypass" } };
export const TwoModes: Story = {};
export const TwoModesFullAccess: Story = { args: { mode: "bypass" } };
export const TwoModesWorkspaceOnly: Story = { args: { agent: { ...STORY_AGENT, access: "workspace" }, mode: "auto" } };
export const TwoModesAfterPlan: Story = { args: { mode: "plan" } };
export const YoloQuestion: Story = {
  render: () => (
    <ComposerModeConfirm mode="yolo" open asksWhenTold onCancel={() => undefined} onConfirm={() => undefined} />
  ),
};
export const FullAccessQuestion: Story = {
  render: () => (
    <ComposerModeConfirm mode="bypass" open asksWhenTold onCancel={() => undefined} onConfirm={() => undefined} />
  ),
};
export const ModelAfterThisTurn: Story = { args: { pendingRuntime: NEXT_MODEL } };
export const ProviderAfterThisTurn: Story = {
  args: { pendingRuntime: { ...NEXT_MODEL, provider: "grok", model: "grok-4.6" } },
};
export const Recording: Story = { args: { recordingSeconds: 7 } };
export const ChatWindow: Story = { args: CHAT_WINDOW };
export const ChatWindowFiveModes: Story = { args: { ...CHAT_WINDOW, agent: FIVE_MODES } };
export const ChatWindowModelAfterThisTurn: Story = { args: { ...CHAT_WINDOW, pendingRuntime: NEXT_MODEL } };
export const ChatWindowRecording: Story = { args: { ...CHAT_WINDOW, recordingSeconds: 7 } };
export const SidePanelWidth: Story = { args: SIDE_PANEL };
export const SidePanelWidthFiveModes: Story = { args: { ...SIDE_PANEL, agent: FIVE_MODES } };
export const SidePanelWidthRecording: Story = { args: { ...SIDE_PANEL, recordingSeconds: 7 } };
export const SidePanelWidthRecordingLastSeconds: Story = {
  args: { ...SIDE_PANEL, mode: "bypass", recordingSeconds: 113 },
};
