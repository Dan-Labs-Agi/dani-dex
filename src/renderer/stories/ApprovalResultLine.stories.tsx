import { ApprovalResultLine } from "@dani-dex/ui/features/conversation/ApprovalResultLine";
import { fn } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";

const result = { turnId: "turn-story", agentName: "Mira", at: 0 };

const meta = {
  title: "Conversation/ApprovalResultLine",
  component: ApprovalResultLine,
  decorators: [
    (Story) => (
      <main class="foundation-story">
        <Story />
      </main>
    ),
  ],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof ApprovalResultLine>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Allowed: Story = { args: { result: { ...result, outcome: "allowed" } } };
export const AlwaysAllowed: Story = {
  args: { result: { ...result, outcome: "always", undo: fn(async () => undefined) } },
};
export const AsksAgain: Story = { args: { result: { ...result, outcome: "asks-again" } } };
export const Denied: Story = { args: { result: { ...result, outcome: "denied" } } };
