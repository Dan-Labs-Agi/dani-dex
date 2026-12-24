import type { AccountUsageWindow } from "@dani-dex/contracts/ipc";
import { accountUsageProviderRows } from "@dani-dex/ui/features/account/account-usage-view";
import type { UsageLimitsProps } from "@dani-dex/ui/features/usage/UsageLimits";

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

export const twoProviders = (claude: [number, number], codex: [number, number]) =>
  accountUsageProviderRows({
    limits: [
      { id: "claude", primary: fiveHours(claude[0]), secondary: week(claude[1]) },
      { id: "codex", primary: fiveHours(codex[0]), secondary: week(codex[1]) },
    ],
  });

export const manyRows = accountUsageProviderRows(
  {
    limits: [
      { id: "claude", primary: fiveHours(91), secondary: week(64) },
      { id: "claude", accountId: "a3a2b3c4d5e6f7083", primary: fiveHours(35), secondary: week(20) },
      { id: "codex", primary: fiveHours(28), secondary: week(41) },
      { id: "grok", primary: null, secondary: week(64) },
      { id: "cursor", primary: month(37), secondary: month(82), tertiary: month(60) },
      { id: "muse", primary: null, secondary: null, readFailed: true },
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

export const longRows = accountUsageProviderRows(
  {
    limits: [
      { id: "claude", primary: fiveHours(12), secondary: week(48) },
      { id: "claude", accountId: "a1a2b3c4d5e6f7081", primary: fiveHours(76), secondary: week(31) },
      {
        id: "muse",
        primary: fiveHours(22),
        secondary: week(30),
        groups: [
          {
            name: "Muse Large Preview with extended thinking and long context",
            models: [],
            primary: fiveHours(22),
            secondary: week(30),
          },
          { name: "Partner models", models: [], primary: fiveHours(64), secondary: null },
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

export const customAgentRows: NonNullable<UsageLimitsProps["customAgentUsage"]> = [
  { id: "devin", name: "Devin", text: "Plan: Team\nACUs used this cycle: 42 of 250\nThe cycle resets in 12 days." },
];

export const mediaCreditRows: NonNullable<UsageLimitsProps["mediaCredits"]> = [
  { key: "sunra", provider: "sunra", name: "Sunra", available: 120, quota: 500 },
  { key: "higgsfield:first", provider: "higgsfield", name: "Higgsfield", available: 860, quota: null, number: 1 },
  { key: "higgsfield:second", provider: "higgsfield", name: "Studio", available: 40, quota: null, number: 2 },
];
