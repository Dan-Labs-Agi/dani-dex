import { ACTIVITY_ICON_WORDS, ActivityIcon, type ActivityIconKind } from "@dani-dex/ui/activity-icon";
import { useText } from "@dani-dex/ui/text";
import { createSignal, For, onSettled } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";

const KINDS: readonly ActivityIconKind[] = [
  "think",
  "read",
  "search",
  "run",
  "edit",
  "web",
  "app",
  "helper",
  "wait",
  "done",
  "failed",
];

const meta = {
  title: "Foundations/ActivityIcon",
  component: ActivityIcon,
  parameters: { layout: "centered" },
} satisfies Meta<typeof ActivityIcon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EveryKind: Story = {
  args: { kind: "think" },
  render: () => {
    const { t } = useText();
    return (
      <div
        style={{
          display: "grid",
          "grid-template-columns": "repeat(4, 32px) auto",
          gap: "var(--dani-space-3)",
          "align-items": "center",
        }}
      >
        <For each={KINDS}>
          {(kind) => (
            <>
              <ActivityIcon kind={kind} size={20} />
              <ActivityIcon kind={kind} size={20} state="rest" />
              <ActivityIcon kind={kind} />
              <ActivityIcon kind={kind} state="rest" />
              <span>{t(ACTIVITY_ICON_WORDS[kind])}</span>
            </>
          )}
        </For>
      </div>
    );
  },
};

export const ChangesKind: Story = {
  args: { kind: "think" },
  render: () => {
    const [step, setStep] = createSignal(0);
    onSettled(() => {
      const timer = window.setInterval(() => setStep((value) => value + 1), 2_400);
      return () => window.clearInterval(timer);
    });
    return <ActivityIcon kind={KINDS[step() % KINDS.length] ?? "think"} size={20} />;
  },
};

export const ComesToRest: Story = {
  args: { kind: "read" },
  render: () => {
    const [resting, setResting] = createSignal(false);
    onSettled(() => {
      const timer = window.setInterval(() => setResting((value) => !value), 1_700);
      return () => window.clearInterval(timer);
    });
    return (
      <div style={{ display: "flex", gap: "var(--dani-space-4)" }}>
        <For each={KINDS.slice(0, 8)}>
          {(kind) => <ActivityIcon kind={kind} size={20} state={resting() ? "rest" : "run"} />}
        </For>
      </div>
    );
  },
};
