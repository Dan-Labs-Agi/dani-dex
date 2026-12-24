import type { RunningJob, WorkRequest } from "@dani-dex/team-client/running-work";
import { RunningNow } from "@dani-dex/ui/features/sidebar/RunningNow";
import type { RunningJobFacts } from "@dani-dex/ui/features/sidebar/sidebar-types";
import { createSignal, untrack } from "solid-js";
import { fn } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { STORY_AGENTS } from "./fixtures";

const REQUESTS: WorkRequest[] = [
  {
    key: "approval",
    reason: "approval",
    place: { kind: "thread", agentId: "chief", taskId: "budget", title: "Q3 budget review" },
    detail: "List the invoices of this quarter.",
    choice: { kind: "command", command: "ls -la invoices/2026-q3", folder: "~/work/finance" },
  },
  {
    key: "question",
    reason: "question",
    place: { kind: "chat", agentId: "research" },
    detail: "Which market do I look at first?",
    choice: { kind: "options", questionId: "market", labels: ["Europe", "India", "North America"] },
  },
  {
    key: "workflow",
    reason: "approval",
    place: { kind: "workflow", agentId: null, workflowId: "weekly", title: "Weekly report" },
    detail: null,
  },
];

function storyJob(source: RunningJob["source"], place: RunningJob["place"], tasks = 1): RunningJob {
  return { key: `${place.kind}:${source}`, source, place, turnId: null, since: null, tasks };
}

const JOBS: RunningJob[] = [
  storyJob("turn", { kind: "chat", agentId: "sales" }),
  storyJob("thread", {
    kind: "thread",
    agentId: "chief",
    taskId: "launch",
    title: "Launch plan for the spring release",
  }),
  storyJob("channel", { kind: "channel", agentId: null, channelId: "launch", title: "Launch team" }, 2),
];

function storyFacts(job: RunningJob): RunningJobFacts {
  return job.source === "turn"
    ? { activity: "read", steps: 7, startedAt: Date.now() - 84_000, plan: { done: 2, total: 5 } }
    : { activity: "think" };
}

function StoryPill(props: { requests: WorkRequest[]; jobs: RunningJob[]; more?: boolean; width?: number }) {
  const [requests, setRequests] = createSignal(untrack(() => props.requests));
  const [open, setOpen] = createSignal(false);
  return (
    <div style={{ width: "280px", padding: "12px", "--sidebar-running-now-width": `${props.width ?? 168}px` }}>
      <RunningNow
        agents={STORY_AGENTS}
        open={open()}
        onOpenChange={setOpen}
        running={{
          work: { requests: requests(), jobs: props.jobs, more: props.more ?? false },
          facts: storyFacts,
          onOpen: fn(),
          onSeeAll: fn(),
          onAnswer: async (request) => {
            setRequests((current) => current.filter((item) => item.key !== request.key));
            return true;
          },
        }}
      />
    </div>
  );
}

const meta = {
  title: "Sidebar/Running now",
  component: StoryPill,
  args: { requests: REQUESTS, jobs: JOBS },
} satisfies Meta<typeof StoryPill>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RunningAndWaiting: Story = {};

export const OnlyRunning: Story = { args: { requests: [] } };

export const OnlyWaiting: Story = { args: { jobs: [], more: true } };

export const Narrow: Story = { args: { width: 60, more: true } };

export const OneNumber: Story = { args: { width: 28 } };
