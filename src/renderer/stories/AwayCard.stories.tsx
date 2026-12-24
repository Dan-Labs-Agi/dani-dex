import { AwayCard } from "@dani-dex/ui/features/sidebar/AwayCard";
import type { SidebarAwayRow } from "@dani-dex/ui/features/sidebar/sidebar-types";
import { fn } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { STORY_AGENTS } from "./fixtures";

const APPROVAL: SidebarAwayRow = {
  key: "approval",
  outcome: "waiting",
  place: { kind: "thread", agentId: "chief", taskId: "budget", title: "Q3 budget review" },
  detail: "ls -la invoices/2026-q3",
  request: {
    key: "approval",
    reason: "approval",
    place: { kind: "thread", agentId: "chief", taskId: "budget", title: "Q3 budget review" },
    detail: "ls -la invoices/2026-q3",
    choice: { kind: "command", command: "ls -la invoices/2026-q3", folder: "~/work/finance" },
  },
};

const FAILED: SidebarAwayRow = {
  key: "failed",
  outcome: "failed",
  place: { kind: "thread", agentId: "sales", taskId: "export", title: "Export of the customer list" },
  detail: "The connection was closed before the answer was complete.",
};

function finishedRow(agentId: string, detail: string | null, title?: string): SidebarAwayRow {
  return {
    key: `${agentId}:${title ?? "chat"}`,
    outcome: "finished",
    place: title ? { kind: "thread", agentId, taskId: title, title } : { kind: "chat", agentId },
    detail,
  };
}

const ROWS: SidebarAwayRow[] = [
  APPROVAL,
  FAILED,
  finishedRow("research", "I compared the three markets. India grows the fastest."),
  finishedRow("chief", null, "Launch plan for the spring release"),
  finishedRow("sales", "The offer is ready for you to read."),
  finishedRow("research", null, "Sources of the report"),
  finishedRow("chief", "All meetings of next week are in your calendar."),
];

function StoryCard(props: { rows: SidebarAwayRow[]; more?: boolean; width?: number }) {
  return (
    <div
      style={{
        display: "flex",
        width: `${props.width ?? 280}px`,
        height: "720px",
        "flex-direction": "column",
        background: "var(--dani-bg-sidebar)",
      }}
    >
      <AwayCard
        agents={STORY_AGENTS}
        away={{ rows: props.rows, more: props.more ?? false, onOpen: fn(), onClose: fn() }}
        onDecide={fn()}
      />
    </div>
  );
}

const meta = {
  title: "Sidebar/Since you last looked",
  component: StoryCard,
  args: { rows: ROWS },
} satisfies Meta<typeof StoryCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MixedOutcomes: Story = {};

export const OneRow: Story = { args: { rows: ROWS.slice(2, 3) } };

export const MoreRequestsUnknown: Story = { args: { rows: ROWS.slice(0, 3), more: true } };

export const NarrowSidebar: Story = { args: { width: 128 } };

export const WideSidebar: Story = { args: { width: 400 } };
