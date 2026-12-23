import {
  type CloudVoiceChoice,
  type CloudVoiceProvider,
  DEFAULT_CLOUD_VOICE,
} from "@dani-dex/contracts/voice-providers";
import { Heading } from "@dani-dex/ui";
import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { CloudVoiceOptions } from "../src/features/settings/CloudVoiceOptions";

const meta = {
  title: "Settings/Cloud voice options",
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function CloudVoiceStory(props: { provider: CloudVoiceProvider; choice: CloudVoiceChoice }) {
  const [choice, setChoice] = createSignal(props.choice);
  return (
    <main class="foundation-story">
      <Heading as="h1" size="lg">
        Voice
      </Heading>
      <div class="settings-story-panel">
        <CloudVoiceOptions
          provider={props.provider}
          choice={choice()}
          disabled={false}
          onChange={(patch) => setChoice({ ...choice(), ...patch })}
        />
      </div>
    </main>
  );
}

/** Gradium shows a Language row and a Voice row over the full lazy-loaded catalog. */
export const Gradium: Story = {
  render: () => <CloudVoiceStory provider="gradium" choice={DEFAULT_CLOUD_VOICE.gradium} />,
};
