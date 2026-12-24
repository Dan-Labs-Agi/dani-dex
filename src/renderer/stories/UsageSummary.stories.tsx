import type { AccountUsageWindow } from "@dani-dex/contracts/ipc";
import { accountUsageProviderRows } from "@dani-dex/ui/features/account/account-usage-view";
import { RailMoveCreditsDialog } from "@dani-dex/ui/features/credits/MoveCreditsDialog";
import { UsageSummary, type UsageSummaryProps } from "@dani-dex/ui/features/window/UsageSummary";
import { createSignal, Show } from "solid-js";
import { fn } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createMockCredits } from "../src/preview/mock-credits";

const nowSeconds = Math.floor(Date.now() / 1_000);

const fiveHours = (usedPercent: number): AccountUsageWindow => ({
  usedPercent,
  windowDurationMins: 300,
  resetsAt: nowSeconds + 2 * 3_600,
});
const week = (usedPercent: number): AccountUsageWindow => ({
  usedPercent,
  windowDurationMins: 10_080,
  resetsAt: nowSeconds + 4 * 86_400,
});
const month = (usedPercent: number): AccountUsageWindow => ({
  usedPercent,
  windowDurationMins: 43_200,
  resetsAt: nowSeconds + 18 * 86_400,
});

const account = (id: string, label: string) =>
  ({ id, label, email: `${label.toLowerCase()}@example.com`, state: "connected", message: null }) as const;

const twoProviders = (claude: [number, number], codex: [number, number]) =>
  accountUsageProviderRows({
    limits: [
      { id: "claude", primary: fiveHours(claude[0]), secondary: week(claude[1]) },
      { id: "codex", primary: fiveHours(codex[0]), secondary: week(codex[1]) },
    ],
  });

const manyRows = accountUsageProviderRows(
  {
    limits: [
      { id: "claude", primary: fiveHours(91), secondary: week(64) },
      { id: "claude", accountId: "a3a2b3c4d5e6f7083", primary: fiveHours(35), secondary: week(20) },
      { id: "codex", primary: fiveHours(28), secondary: week(41) },
      { id: "grok", primary: null, secondary: week(64) },
      { id: "cursor", primary: month(37), secondary: month(82), tertiary: month(60) },
      { id: "antigravity", primary: null, secondary: null, readFailed: true },
      { id: "kimi", primary: fiveHours(44), secondary: week(18), tertiary: month(12) },
    ],
  },
  [
    {
      id: "claude",
      state: "available",
      accounts: [account("default", "Personal"), account("a3a2b3c4d5e6f7083", "Team")],
    },
  ],
);

const longRows = accountUsageProviderRows(
  {
    limits: [
      { id: "claude", primary: fiveHours(12), secondary: week(48) },
      { id: "claude", accountId: "a1a2b3c4d5e6f7081", primary: fiveHours(76), secondary: week(31) },
      {
        id: "antigravity",
        primary: fiveHours(22),
        secondary: week(30),
        groups: [
          {
            name: "Gemini 3 Pro Preview with extended thinking",
            models: [],
            primary: fiveHours(22),
            secondary: week(30),
          },
          { name: "Claude and other partner models", models: [], primary: fiveHours(64), secondary: null },
        ],
      },
    ],
  },
  [
    {
      id: "claude",
      state: "available",
      accounts: [
        account("default", "Personal"),
        account("a1a2b3c4d5e6f7081", "Research and development of the northern region"),
      ],
    },
  ],
);

function SummaryPreview(props: Partial<UsageSummaryProps> & { movable?: boolean }) {
  const [agents, setAgents] = createSignal(true);
  const [ask, setAsk] = createSignal(false);
  const [moving, setMoving] = createSignal(false);
  const calls = createMockCredits({
    balance: 4_200,
    servers: [{ serverId: "team", name: "Studio server", role: "owner", balance: 1_799 }],
  });
  return (
    <div
      style={{
        display: "flex",
        height: "100vh",
        "align-items": "flex-end",
        padding: "8px",
        background: "var(--dani-bg-sidebar)",
        color: "var(--dani-text-primary)",
      }}
    >
      <UsageSummary
        usageRows={props.usageRows ?? []}
        customAgentUsage={props.customAgentUsage}
        mediaCredits={props.mediaCredits}
        onMediaCredits={props.onMediaCredits}
        onUsage={props.onUsage ?? fn()}
        onCredits={props.onCredits}
        creditsCurrent={props.creditsCurrent ?? false}
        creditBalance={props.creditBalance}
        creditWelcome={props.creditWelcome}
        creditWalletName={props.creditWalletName}
        creditAgents={props.movable ? agents() : undefined}
        onCreditAgentsChange={props.movable ? setAgents : undefined}
        creditAsk={props.movable ? ask() : undefined}
        onCreditAskChange={props.movable ? setAsk : undefined}
        onCreditMove={props.movable ? () => setMoving(true) : undefined}
        onCreditPrices={fn()}
      />
      <Show when={moving()}>
        <RailMoveCreditsDialog
          calls={() => calls}
          server={{ serverId: "team", name: "Studio server", role: "owner", balance: 1_799 }}
          onChange={fn()}
          onClose={() => setMoving(false)}
        />
      </Show>
    </div>
  );
}

const meta = {
  title: "Window/UsageSummary",
  component: SummaryPreview,
  args: { onUsage: fn(), onMediaCredits: fn(), onCredits: fn(), creditBalance: 1_799 },
} satisfies Meta<typeof SummaryPreview>;

export default meta;

type Story = StoryObj<typeof meta>;

export const LittleUsed: Story = {
  args: { usageRows: twoProviders([12, 8], [4, 21]) },
};

export const Warning: Story = {
  args: { usageRows: twoProviders([46, 79], [4, 21]), movable: true, creditWalletName: "Studio server" },
};

export const AtTheLimit: Story = {
  args: { usageRows: twoProviders([100, 79], [4, 21]) },
};

export const ManyProviders: Story = {
  args: {
    usageRows: manyRows,
    customAgentUsage: [
      { id: "devin", name: "Devin", text: "Plan: Team\nACUs used this cycle: 42 of 250\nThe cycle resets in 12 days." },
    ],
    mediaCredits: [
      { key: "sunra", provider: "sunra", name: "Sunra", available: 120, quota: 500 },
      { key: "higgsfield:first", provider: "higgsfield", name: "Higgsfield", available: 860, quota: null, number: 1 },
      { key: "higgsfield:second", provider: "higgsfield", name: "Studio", available: 0, quota: null, number: 2 },
    ],
    movable: true,
    creditWelcome: 500,
    creditWalletName: "Studio server",
  },
};

export const NoData: Story = {
  args: { usageRows: [] },
};

export const ReadFailed: Story = {
  args: {
    usageRows: accountUsageProviderRows({
      limits: [{ id: "claude", primary: null, secondary: null, readFailed: true }],
    }),
    creditBalance: undefined,
  },
};

export const LongNames: Story = {
  args: { usageRows: longRows, movable: true, creditBalance: 1_248_250.5 },
};

export const RightToLeft: Story = {
  args: { usageRows: twoProviders([46, 79], [4, 21]), movable: true, creditWelcome: 500 },
  globals: { locale: "ar" },
};

export const LightTheme: Story = {
  args: { usageRows: twoProviders([46, 79], [100, 21]), movable: true },
  globals: { colorScheme: "light" },
};
