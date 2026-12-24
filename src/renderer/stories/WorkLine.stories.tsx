import type { ActivityIconKind } from "@dani-dex/ui/activity-icon";
import type { AgentWork } from "@dani-dex/ui/features/conversation/AgentActivity";
import type { AgentStep, AgentStepsTrace } from "@dani-dex/ui/features/conversation/AgentSteps";
import { WorkLine } from "@dani-dex/ui/features/conversation/WorkLine";
import { createSignal, onSettled } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { STORY_AGENTS } from "./fixtures";

const meta = {
  title: "Conversation/WorkLine",
  component: WorkLine,
  parameters: { layout: "padded" },
} satisfies Meta<typeof WorkLine>;

export default meta;
type Story = StoryObj<typeof meta>;

const agentName = STORY_AGENTS[0]?.name;

const step = (activity: ActivityIconKind, text: string): AgentStep => ({
  id: `${activity}:${text}`,
  kind: "progress",
  text,
  activity,
  endedAt: 1,
});

const STEPS: AgentStep[] = [
  { id: "thought", kind: "thinking", text: "I read the notes first, then I check the numbers." },
  step("read", "Reading a file…"),
  step("search", "Searching sources…"),
  step("run", "Running a command…"),
  { id: "note", kind: "note", text: "Also compare the numbers with the report from March." },
  step("read", "Reading the report…"),
  step("edit", "Editing a file…"),
  step("web", "Opening a page…"),
  step("helper", "Asking Scout for the calendar…"),
];

const KINDS: ActivityIconKind[] = ["read", "search", "run", "edit", "web", "helper"];

const START = Date.UTC(2026, 11, 24, 9);
const TRACE: AgentStepsTrace = {
  keyboard: "pc",
  spans: () => [
    { id: "turn", parentId: null, name: "Chief", kind: "model", icon: "agent", start: START, end: START + 48_000 },
    {
      id: "read:Reading a file…",
      parentId: "turn",
      name: "Reading a file…",
      kind: "tool",
      start: START + 2_000,
      end: START + 9_000,
    },
  ],
};

interface TurnPart {
  work: AgentWork;
  kinds: readonly ActivityIconKind[];
}

const working = (kind: ActivityIconKind, steps: number, ms: number): AgentWork => ({
  state: "working",
  kind,
  steps,
  ms,
});

const TURN: readonly TurnPart[] = [
  { work: working("think", 0, 1_000), kinds: [] },
  { work: working("read", 1, 4_000), kinds: [] },
  { work: working("search", 2, 9_000), kinds: KINDS.slice(0, 1) },
  { work: working("run", 3, 14_000), kinds: KINDS.slice(0, 2) },
  { work: { state: "waiting", kind: "wait", steps: 3, ms: 20_000 }, kinds: KINDS.slice(0, 3) },
  { work: working("edit", 5, 26_000), kinds: KINDS.slice(0, 3) },
  { work: working("web", 6, 31_000), kinds: KINDS.slice(0, 4) },
  { work: working("helper", 7, 38_000), kinds: KINDS.slice(0, 5) },
  { work: { state: "writing", kind: "edit", steps: 7, ms: 44_000 }, kinds: KINDS },
  { work: { state: "done", kind: "done", steps: 7, ms: 48_000 }, kinds: KINDS },
];

export const OneTurn: Story = {
  args: { agentName, work: working("think", 0, 0) },
  render: () => {
    const [part, setPart] = createSignal(0);
    onSettled(() => {
      const timer = window.setInterval(() => setPart((value) => (value + 1) % (TURN.length + 2)), 1_600);
      return () => window.clearInterval(timer);
    });
    const shown = () => TURN[Math.min(part(), TURN.length - 1)];
    return (
      <WorkLine
        agentName={agentName}
        work={shown()?.work ?? working("think", 0, 0)}
        kinds={shown()?.kinds}
        steps={STEPS.slice(0, shown()?.work.steps)}
      />
    );
  },
};

export const FirstMoment: Story = { args: { agentName, work: working("think", 0, 0) } };

export const Working: Story = {
  args: { agentName, work: working("run", 3, 12_000), kinds: KINDS.slice(0, 2), steps: STEPS.slice(0, 4) },
};

export const WaitingForYou: Story = {
  args: {
    agentName,
    work: { state: "waiting", kind: "wait", steps: 3, ms: 20_000 },
    waitingText: "Waiting for your approval",
    kinds: KINDS.slice(0, 3),
    steps: STEPS.slice(0, 4),
  },
};

export const WaitingForProvider: Story = {
  args: { agentName, work: working("think", 2, 377_000), waitingFor: "Grok", kinds: KINDS.slice(0, 2) },
};

export const Finished: Story = {
  args: {
    agentName,
    work: { state: "done", kind: "done", steps: 7, ms: 48_000 },
    kinds: KINDS,
    steps: STEPS,
    trace: TRACE,
  },
};

export const FinishedOpen: Story = { args: { ...Finished.args, stepsOpenByDefault: true } };

export const FinishedWithMemory: Story = {
  args: {
    agentName,
    work: { state: "done", kind: "done", steps: 2, ms: 9_000 },
    kinds: KINDS.slice(0, 2),
    steps: [
      ...STEPS.slice(0, 3),
      {
        id: "memory",
        kind: "memory",
        change: { memoryId: "memory", action: "saved", text: "No meetings before 11." },
      },
    ],
    trace: TRACE,
  },
};

export const FinishedWithoutSteps: Story = {
  args: { agentName, work: { state: "done", kind: "done", steps: 0, ms: 3_000 }, trace: TRACE },
};

export const Failed: Story = {
  args: {
    agentName,
    work: { state: "failed", kind: "failed", steps: 3, ms: 14_000 },
    kinds: KINDS.slice(0, 3),
    steps: STEPS.slice(0, 4),
    trace: TRACE,
  },
};

export const Stopped: Story = {
  args: {
    agentName,
    work: { state: "stopped", kind: "failed", steps: 3, ms: 14_000 },
    kinds: KINDS.slice(0, 3),
    steps: STEPS.slice(0, 4),
    trace: TRACE,
  },
};

export const NarrowChatWindow: Story = {
  args: { ...Finished.args },
  render: (args) => (
    <div style={{ width: "348px" }}>
      <WorkLine {...args} />
    </div>
  ),
};
