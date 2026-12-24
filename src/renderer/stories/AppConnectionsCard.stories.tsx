import { AppConnectionsCard } from "@dani-dex/ui/features/conversation/AppConnectionsCard";
import { fn } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";

const meta = {
  title: "Conversation/App connections",
  component: AppConnectionsCard,
  render: (args) => (
    <main style={{ width: "min(560px, 100vw)", padding: "var(--dani-space-4)" }}>
      <AppConnectionsCard {...args} />
    </main>
  ),
  args: {
    rows: [
      { slug: "gmail", name: "Gmail", state: "connected" },
      { slug: "slack", name: "Slack", state: "waiting" },
      { slug: "telegram", name: "Telegram", state: "queued" },
      { slug: "stripe", name: "Stripe", state: "idle" },
      { slug: "figma", name: "Figma", state: "idle" },
      { slug: "hubspot", name: "HubSpot", state: "failed" },
      { slug: "github", name: "GitHub", state: "checking" },
    ],
    signedIn: true,
    stale: false,
    available: true,
    onConnect: fn(),
    onOpenAgain: fn(),
    onSkip: fn(),
    onSignIn: fn(),
    onRefresh: fn(),
  },
  parameters: { layout: "centered", a11y: { test: "error" } },
} satisfies Meta<typeof AppConnectionsCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const SignedOut: Story = { args: { signedIn: false } };
