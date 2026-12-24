import { Button, Toaster, toast } from "@dani-dex/ui";
import { GitHubStarToast } from "@dani-dex/ui/features/github-star/GitHubStarToast";
import { createSignal, onCleanup } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";

const meta = {
  title: "Conversation/GitHub star toast",
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const TOAST_ID = "story-github-star";

function raise(alreadyThanked: boolean): void {
  const [thanked, setThanked] = createSignal(alreadyThanked);
  toast(
    () => (
      <GitHubStarToast thanked={thanked()} onStar={() => setThanked(true)} onClose={() => toast.dismiss(TOAST_ID)} />
    ),
    {
      id: TOAST_ID,
      duration: Number.POSITIVE_INFINITY,
      unstyled: true,
      closeButton: false,
      class: "github-star-toast-host",
    },
  );
}

export const AfterThirdMessage: Story = {
  render: () => {
    onCleanup(() => toast.dismiss(TOAST_ID));
    return (
      <main class="foundation-story">
        <Button type="button" onClick={() => raise(false)}>
          Send the third message
        </Button>
        <Toaster />
      </main>
    );
  },
};

export const AfterTheStar: Story = {
  render: () => {
    onCleanup(() => toast.dismiss(TOAST_ID));
    return (
      <main class="foundation-story">
        <Button type="button" onClick={() => raise(true)}>
          Star the project
        </Button>
        <Toaster />
      </main>
    );
  },
};
