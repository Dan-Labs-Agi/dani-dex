import { accountUsageProviderRows } from "@dani-dex/ui/features/account/account-usage-view";
import {
  PageRail,
  type PageRailHideableItem,
  type PageRailPage,
  type PageRailProps,
} from "@dani-dex/ui/features/window/PageRail";
import { useText } from "@dani-dex/ui/text";
import { createSignal } from "solid-js";
import { fn } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";

const nowSeconds = Math.floor(Date.now() / 1_000);

const usageRows = accountUsageProviderRows({
  limits: [
    {
      id: "claude",
      primary: { usedPercent: 12, windowDurationMins: 300, resetsAt: nowSeconds + 2 * 3_600 },
      secondary: { usedPercent: 46, windowDurationMins: 10_080, resetsAt: nowSeconds + 3 * 86_400 },
    },
    {
      id: "codex",
      primary: { usedPercent: 4, windowDurationMins: 300, resetsAt: nowSeconds + 2 * 3_600 },
      secondary: { usedPercent: 21, windowDurationMins: 10_080, resetsAt: nowSeconds + 4 * 86_400 },
    },
  ],
});

const signOutPending = () => new Promise<void>(() => undefined);
const signOutRefused = async () => {
  throw new Error();
};

function FootPreview(
  props: Pick<PageRailProps, "usageRows" | "creditBalance" | "customAgentUsage" | "mediaCredits"> & {
    name: string | null;
    onSignOut?: () => Promise<void>;
    updateReady?: boolean;
    creditsShown?: boolean;
  },
) {
  const { t } = useText();
  const [current, setCurrent] = createSignal<PageRailPage | null>("agents");
  const [hidden, setHidden] = createSignal<readonly PageRailHideableItem[]>(props.creditsShown ? [] : ["credits"]);
  const accountMenu = (): PageRailProps["accountMenu"] => ({
    account: { id: "person", email: "person@example.com", name: props.name, avatarUrl: null },
    settingsKeys: "Ctrl+,",
    onSignOut: props.onSignOut,
    help: {
      news: [{ headline: "One sidebar with one menu at its foot", date: "2026-12-24" }],
      onOpenWhatsNew: fn(),
      onOpenChangelog: fn(),
      onOpenGuides: fn(),
      onReportProblem: fn(),
      onSendFeedback: fn(),
    },
  });
  return (
    <div
      class="app-frame-one-sidebar"
      style={{ height: "100vh", width: "280px", background: "var(--dani-bg-sidebar)" }}
    >
      <PageRail
        hidden={false}
        current={current()}
        pinned={["schedule"]}
        onPinChange={fn()}
        usageRows={props.usageRows}
        customAgentUsage={props.customAgentUsage}
        mediaCredits={props.mediaCredits}
        onMediaCredits={fn()}
        onAgents={() => setCurrent("agents")}
        onSchedule={() => setCurrent("schedule")}
        onUsage={() => setCurrent("usage")}
        onCredits={() => setCurrent("credits")}
        creditBalance={props.creditBalance}
        onMarketplace={fn()}
        onSettings={() => setCurrent("settings")}
        settingsNotice={props.updateReady ? t("account.update.ready") : undefined}
        hiddenItems={hidden()}
        onHiddenChange={(item, hide) =>
          setHidden((items) => (hide ? [...items, item] : items.filter((other) => other !== item)))
        }
        help={null}
        accountMenu={accountMenu()}
      >
        {(parts) => (
          <div
            style={{ display: "flex", height: "100%", "flex-direction": "column", "justify-content": "space-between" }}
          >
            {parts.pages()}
            {parts.foot()}
          </div>
        )}
      </PageRail>
    </div>
  );
}

const meta = {
  title: "Window/AccountRow",
  component: FootPreview,
  args: { name: "Dani Example", usageRows, creditBalance: 1_799.5, onSignOut: fn(async () => undefined) },
} satisfies Meta<typeof FootPreview>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const UpdateReady: Story = {
  args: { updateReady: true },
};

export const CreditsShown: Story = {
  args: { creditsShown: true },
};

export const NoLimitData: Story = {
  args: { usageRows: [] },
};

export const LongName: Story = {
  args: { name: "Maximiliane Alexandra von Hohenstein-Wittgenstein", creditBalance: 1_248_250.5 },
};

export const SigningOut: Story = {
  args: { onSignOut: signOutPending },
};

export const SignOutFailed: Story = {
  args: { onSignOut: signOutRefused },
};

export const RightToLeft: Story = {
  globals: { locale: "ar" },
};
