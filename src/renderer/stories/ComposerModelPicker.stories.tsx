import { ComposerAddMenu } from "@dani-dex/ui/features/conversation/ComposerAddMenu";
import { ComposerEditor } from "@dani-dex/ui/features/conversation/ComposerEditor";
import { ComposerModelPicker, type ComposerPendingModel } from "@dani-dex/ui/features/conversation/ComposerModelPicker";
import { ComposerModeMenu } from "@dani-dex/ui/features/conversation/ComposerModeMenu";
import { ComposerSendControl } from "@dani-dex/ui/features/conversation/ComposerSendControl";
import type { ComponentProps } from "@solidjs/web";
import { createSignal } from "solid-js";
import { fn } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { STORY_AGENT, STORY_AGENT_STATUS, STORY_AGENTS, STORY_MODELS, storyRuntimeSettings } from "./fixtures";

type Picker = ComponentProps<typeof ComposerModelPicker>["picker"];
type Mode = ComponentProps<typeof ComposerModeMenu>["mode"];

function Composer(props: { width: string; mode: Mode; picker: Picker; pending?: ComposerPendingModel | undefined }) {
  const [draft, setDraft] = createSignal("");
  const [mode, setMode] = createSignal<Mode>(props.mode);
  const [adding, setAdding] = createSignal(false);
  return (
    <div class="composer-wrap" style={{ width: props.width, "max-width": "calc(100vw - 32px)" }}>
      <form class="composer" onSubmit={(event) => event.preventDefault()}>
        <div class="composer-input-label">
          <ComposerEditor
            agentId={STORY_AGENT.id}
            agents={STORY_AGENTS}
            value={draft()}
            placeholder={`Message ${STORY_AGENT.name}`}
            ariaLabel={`Message to ${STORY_AGENT.name}`}
            disabled={false}
            onSubmit={fn()}
            onValueChange={setDraft}
          />
        </div>
        <div class="composer-toolbar">
          <ComposerAddMenu open={adding()} onOpenChange={setAdding} disabled={false} onAttach={fn()} />
          <ComposerModeMenu
            mode={mode()}
            modes={["ask", "auto", "plan", "bypass"]}
            onChange={async (next) => {
              setMode(next);
            }}
          />
          <div class="composer-primary-actions">
            <ComposerModelPicker picker={props.picker} pending={props.pending} />
            <ComposerSendControl
              stop={false}
              onStop={fn()}
              label="Send message"
              disabled={draft().trim().length === 0}
              busy={false}
            />
          </div>
        </div>
      </form>
    </div>
  );
}

const picker: Picker = {
  provider: storyRuntimeSettings(STORY_AGENT).provider,
  value: STORY_AGENT.model,
  reasoningEffort: STORY_AGENT.reasoningEffort,
  modelOptions: STORY_MODELS,
  agentStatus: STORY_AGENT_STATUS,
  accountChoice: true,
  onChange: fn(),
  onReasoningEffortChange: fn(),
};

const meta = {
  title: "Conversation/ComposerModelPicker",
  component: Composer,
  args: { width: "640px", mode: "ask", picker },
  parameters: { layout: "centered", a11y: { test: "error" } },
} satisfies Meta<typeof Composer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Bypass: Story = { args: { mode: "bypass" } };
export const ModelAfterThisTurn: Story = {
  args: {
    pending: { running: "GPT-5.6 Luna", next: "GPT-5.6 Terra" },
    picker: { ...picker, value: "gpt-5.6-terra" },
  },
};
export const ProviderAfterThisTurn: Story = {
  args: {
    pending: { running: "Codex · GPT-5.6 Luna", next: "Grok · Grok 4.6" },
    picker: { ...picker, provider: "grok", value: "grok-4.6" },
  },
};
export const Narrow: Story = { args: { width: "300px" } };
export const Narrowest: Story = { args: { ...ModelAfterThisTurn.args, width: "220px" } };
