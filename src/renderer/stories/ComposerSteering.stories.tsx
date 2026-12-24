import type { BusyMessageMode, QueueDelivery, QueueSnapshot } from "@dani-dex/contracts/ipc";
import { Button } from "@dani-dex/ui";
import type { AgentMessage } from "@dani-dex/ui/data";
import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { CONVERSATION_STORY_MESSAGES, StoryConversation } from "./conversation-story-support";
import { STORY_AGENT } from "./fixtures";

const TURN_ID = "story-running-turn";
const NOTE_ID = "story-given-note";
const NOTE_TEXT = "Also keep the old function names.";
const GIVEN_NOTE: AgentMessage = {
  id: NOTE_ID,
  turnId: TURN_ID,
  author: "you",
  body: NOTE_TEXT,
  time: "10:02",
  steered: true,
};
const QUEUED_NOTE: QueueDelivery = {
  id: NOTE_ID,
  messageId: NOTE_ID,
  recipientAgentId: STORY_AGENT.id,
  sender: { kind: "user" },
  text: NOTE_TEXT,
  attachments: [],
  replyToMessageId: null,
  status: "queued",
  position: 1,
  turnId: null,
  error: null,
  createdAt: "2026-08-19T10:02:00.000Z",
};
const MESSAGES_WITH_NOTE = [...CONVERSATION_STORY_MESSAGES, GIVEN_NOTE];
const EMPTY_QUEUE: QueueSnapshot = { agentId: STORY_AGENT.id, deliveries: [] };
const QUEUE_WITH_NOTE: QueueSnapshot = { agentId: STORY_AGENT.id, deliveries: [QUEUED_NOTE] };

function SteeringComposer(props: { width: string; height: string; mode: BusyMessageMode }) {
  const [running, setRunning] = createSignal(true);
  const [returned, setReturned] = createSignal(false);
  return (
    <section style={{ width: props.width, "max-width": "100vw" }}>
      <div style={{ display: "flex", gap: "8px", padding: "8px" }}>
        <Button type="button" variant="outline" size="sm" onClick={() => setRunning((value) => !value)}>
          {running() ? "End the turn" : "Start a turn"}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => setReturned((value) => !value)}>
          {returned() ? "Give the message" : "Put the message back in the queue"}
        </Button>
      </div>
      <div style={{ height: props.height, overflow: "hidden" }}>
        <StoryConversation
          agent={STORY_AGENT}
          activeTurnId={running() ? TURN_ID : null}
          defaultBusyMessageMode={props.mode}
          messages={returned() ? CONVERSATION_STORY_MESSAGES : MESSAGES_WITH_NOTE}
          queue={returned() ? QUEUE_WITH_NOTE : EMPTY_QUEUE}
        />
      </div>
    </section>
  );
}

const CHAT_WINDOW = { width: "380px", height: "480px" };

const meta = {
  title: "Conversation/ComposerSteering",
  component: SteeringComposer,
  args: { width: "760px", height: "720px", mode: "steer" },
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
} satisfies Meta<typeof SteeringComposer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Steers: Story = {};
export const Waits: Story = { args: { mode: "queue" } };
export const ChatWindowSteers: Story = { args: CHAT_WINDOW };
export const ChatWindowWaits: Story = { args: { ...CHAT_WINDOW, mode: "queue" } };
