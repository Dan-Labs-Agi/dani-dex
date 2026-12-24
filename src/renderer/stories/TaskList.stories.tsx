import { TaskList, type TaskListItem } from "@dani-dex/ui/features/conversation/TaskList";
import { createSignal, onSettled } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";

const LABELS = [
  "Read the project structure",
  "Find where the settings are saved",
  "Add the migration for the new column",
  "Update the settings panel",
  "Run the focused tests",
];

function tasks(doneCount: number, progress?: number): TaskListItem[] {
  return LABELS.map((label, index) => ({
    id: `task-${index}`,
    label,
    state: index < doneCount ? "done" : index === doneCount ? "active" : "pending",
    progress: index === doneCount ? progress : undefined,
  }));
}

const meta = {
  title: "Conversation/Task list",
  component: TaskList,
  render: (args) => (
    <main style={{ width: "min(560px, 100vw)", padding: "var(--dani-space-4)" }}>
      <TaskList {...args} />
    </main>
  ),
  args: { items: tasks(1, 0.65) },
  parameters: { layout: "centered", a11y: { test: "error" } },
} satisfies Meta<typeof TaskList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const InProgress: Story = {};

export const NotStarted: Story = { args: { items: tasks(-1) } };

export const Done: Story = { args: { items: tasks(LABELS.length) } };

export const Collapsed: Story = { args: { defaultOpen: false } };

export const CustomTitle: Story = { args: { title: "Plan for the settings migration" } };

export const LongLabels: Story = {
  args: {
    items: [
      {
        id: "long-0",
        label: "Compare the saved workspace settings with the defaults and keep every value that the person changed",
        state: "done",
      },
      {
        id: "long-1",
        label: "Move the provider selection into the agent record so that it stays after a restart",
        state: "active",
        progress: 0.3,
      },
      { id: "long-2", label: "Remove the old settings key after the migration succeeds", state: "pending" },
    ],
  },
};

const PLAN_TITLE = "Plan · 5 steps · Move the settings to the new table";

function atStep2(detail: string): TaskListItem[] {
  return tasks(1).map((item, index) => ({
    ...item,
    ms: [48_000, 21_000][index],
    detail: index === 1 ? detail : undefined,
  }));
}

export const RunningAtStep2: Story = {
  args: { title: PLAN_TITLE, items: atStep2("Reading your files"), run: "running", ms: 74_000 },
};

export const WaitingAtStep2: Story = {
  args: { title: PLAN_TITLE, items: atStep2("Waiting for you"), run: "waiting", ms: 74_000 },
};

export const DoneWithTimes: Story = {
  args: {
    title: PLAN_TITLE,
    items: tasks(LABELS.length).map((item, index) => ({ ...item, ms: 12_000 + index * 19_000 })),
    run: "ended",
    ms: 262_000,
  },
};

function stoppedTasks(times: readonly number[]): TaskListItem[] {
  return tasks(2).map((item, index) => ({
    ...item,
    state: index < 2 ? "done" : "pending",
    stopped: index === 2,
    ms: times[index],
  }));
}

export const StoppedAtStep3: Story = {
  args: {
    title: "Plan · 5 steps · Stopped",
    items: stoppedTasks([48_000, 66_000]),
    run: "stopped",
    ms: 131_000,
    onContinue: () => {},
  },
};

export const AfterReload: Story = {
  args: {
    title: "Plan · 5 steps · Stopped",
    items: stoppedTasks([]),
    run: "stopped",
    ms: 131_000,
    onContinue: () => {},
  },
};

export const Live: Story = {
  render: (args) => {
    const [step, setStep] = createSignal(0);
    const stepsPerTask = 10;
    const lastStep = LABELS.length * stepsPerTask + 12;
    onSettled(() => {
      const timer = window.setInterval(() => setStep((value) => (value >= lastStep ? 0 : value + 1)), 300);
      return () => window.clearInterval(timer);
    });
    const items = () => {
      const doneCount = Math.min(Math.floor(step() / stepsPerTask), LABELS.length);
      return tasks(doneCount, (step() % stepsPerTask) / stepsPerTask);
    };
    return (
      <main style={{ width: "min(560px, 100vw)", padding: "var(--dani-space-4)" }}>
        <TaskList {...args} items={items()} />
      </main>
    );
  },
};
