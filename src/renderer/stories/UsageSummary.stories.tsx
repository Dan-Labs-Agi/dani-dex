import { accountUsageProviderRows } from "@dani-dex/ui/features/account/account-usage-view";
import { UsageSummary, type UsageSummaryProps } from "@dani-dex/ui/features/window/UsageSummary";
import { fn } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { customAgentRows, longRows, manyRows, mediaCreditRows, twoProviders } from "./usage-limit-rows";

function SummaryPreview(props: Partial<UsageSummaryProps>) {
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
        {...props}
        usageRows={props.usageRows ?? []}
        onUsage={props.onUsage ?? fn()}
        creditsCurrent={props.creditsCurrent ?? false}
      />
    </div>
  );
}

const meta = {
  title: "Window/UsageSummary",
  component: SummaryPreview,
  args: { onUsage: fn(), onCredits: fn(), creditBalance: 1_799 },
} satisfies Meta<typeof SummaryPreview>;

export default meta;

type Story = StoryObj<typeof meta>;

export const LittleUsed: Story = {
  args: { usageRows: twoProviders([12, 8], [4, 21]) },
};

export const Warning: Story = {
  args: { usageRows: twoProviders([46, 79], [4, 21]) },
};

export const AtTheLimit: Story = {
  args: { usageRows: twoProviders([100, 79], [4, 21]) },
};

export const FiveAccounts: Story = {
  args: { usageRows: manyRows.slice(0, 5), customAgentUsage: customAgentRows, mediaCredits: mediaCreditRows },
};

export const ManyProviders: Story = {
  args: { usageRows: manyRows, customAgentUsage: customAgentRows, mediaCredits: mediaCreditRows },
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
  args: { usageRows: longRows, creditBalance: 1_248_250.5 },
};

export const RightToLeft: Story = {
  args: { usageRows: twoProviders([46, 79], [4, 21]) },
  globals: { locale: "ar" },
};

export const LightTheme: Story = {
  args: { usageRows: twoProviders([46, 79], [100, 21]) },
  globals: { colorScheme: "light" },
};
