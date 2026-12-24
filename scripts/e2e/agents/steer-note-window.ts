import { resolve } from "node:path";
import type { AgentEvent, ConversationMessage, QueueDelivery, QueueSnapshot } from "@dani-dex/contracts/ipc";
import { createMemo, createRoot, createSignal, flush } from "solid-js";

Object.assign(globalThis, { window: { document: {}, navigator: { userAgent: "" } } });
const rendererModule = (path: string) => import(resolve(import.meta.dirname, "../../../src/renderer/src", path));
const { toAgentMessages }: { toAgentMessages: (messages: readonly ConversationMessage[], agentId: string) => Row[] } =
  await rendererModule("app-message-projection.ts");
const {
  presentQueueDeliveries,
  withoutReturnedNotes,
}: {
  presentQueueDeliveries: (input: {
    snapshot: QueueSnapshot | undefined;
    activeTurnId: string | null;
    renderedMessageIds: ReadonlySet<string>;
  }) => QueueDelivery[];
  withoutReturnedNotes: (messages: readonly Row[], snapshot: QueueSnapshot | undefined) => readonly Row[];
} = await rendererModule("queue-reconciliation.ts");
const { noteTurnEvent }: { noteTurnEvent: (lines: StepLines, event: TurnEvent, at: number) => StepLines } =
  await rendererModule("features/conversation/turn-step-lines.ts");
const { createTurnSteps }: { createTurnSteps: (deps: StepsInput) => { stepsOfTurn: (turnId: string) => Step[] } } =
  await rendererModule("features/conversation/turn-steps.ts");
const { createScrollStore }: { createScrollStore: (deps: ChatInput) => { shownMessages: () => Row[] } } =
  await rendererModule("features/conversation/stores/scroll-store.ts");

Reflect.deleteProperty(globalThis, "window");

type TurnEvent = Extract<AgentEvent, { type: "turn-started" | "turn-progress" | "turn-completed" }>;
type StepLines = Readonly<Record<string, { lines: readonly { text: string }[] }>>;

export interface Row {
  id: string;
  turnId?: string;
  author: string;
  kind?: string;
  body: string;
  steered?: true;
}

interface Step {
  id: string;
  kind: string;
  text?: string;
}

interface StepsInput {
  messages: () => readonly Row[];
  lines: () => StepLines;
  activeTurnId: () => string | null;
  joinedQueue: () => QueueSnapshot | undefined;
}

interface ChatInput {
  props: {
    readonly messages: readonly Row[];
    readonly activeTurnId: string | null;
    readonly turnStepLines: StepLines;
    responseStyle: "natural";
    agent: { id: string; provider: string };
  };
  pendingMessages: () => Row[];
  handedOverRowKeys: () => ReadonlyMap<string, string>;
  elements: Record<"scrollElement" | "virtualRoot" | "unreadMessagesDivider", () => undefined>;
  sticky: { getStickToLatest: () => boolean; getCurrentUnreadCount: () => number };
  markingRead: () => boolean;
  drawLatestFirst: () => boolean;
}

export interface SteerNoteWindow {
  receive: (event: AgentEvent) => void;
  openChat: () => void;
  closeChat: () => void;
  chatOpen: () => boolean;
  received: (messageId: string) => boolean;
  rows: () => Row[];
  steps: (turnId: string) => Step[];
  liveSteps: (turnId: string) => number;
  queued: () => string[];
  waits: (deliveryId: string) => boolean;
  dispose: () => void;
}

interface SteerNoteWindowOptions {
  joinedServer: boolean;
  hostClockAheadMs: number;
  refreshesOnlyTheOpenChat: boolean;
}

interface OpenChat {
  shown: () => readonly Row[];
  steps: (turnId: string) => Step[];
  close: () => void;
}

export function createSteerNoteWindow(
  agent: { id: string; provider: string },
  { joinedServer, hostClockAheadMs, refreshesOnlyTheOpenChat }: SteerNoteWindowOptions,
): SteerNoteWindow {
  const none = () => undefined;
  const onHostClock = (createdAt: string) => new Date(Date.parse(createdAt) + hostClockAheadMs).toISOString();
  return createRoot((dispose) => {
    const [messages, setMessages] = createSignal<readonly Row[]>([]);
    const [queue, setQueue] = createSignal<QueueSnapshot>();
    const [activeTurnId, setActiveTurnId] = createSignal<string | null>(null);
    const [lines, setLines] = createSignal<StepLines>({});
    let latest: readonly Row[] = [];
    const mountChat = () =>
      createRoot((close): OpenChat => {
        const shown = createMemo(() => withoutReturnedNotes(messages(), queue()));
        const joinedQueue = () => (joinedServer ? queue() : undefined);
        const turnSteps = createTurnSteps({ messages: shown, lines, activeTurnId, joinedQueue });
        return { shown, steps: (turnId) => turnSteps.stepsOfTurn(turnId), close };
      });
    let chat: OpenChat | undefined = mountChat();
    const shown = () => chat?.shown() ?? [];
    const rows = () =>
      createRoot((close) => {
        const { shownMessages } = createScrollStore({
          props: {
            messages: shown(),
            activeTurnId: activeTurnId(),
            turnStepLines: lines(),
            responseStyle: "natural",
            agent,
          },
          pendingMessages: () => [],
          handedOverRowKeys: () => new Map(),
          elements: { scrollElement: none, virtualRoot: none, unreadMessagesDivider: none },
          sticky: { getStickToLatest: () => true, getCurrentUnreadCount: () => 0 },
          markingRead: () => false,
          drawLatestFirst: () => false,
        });
        const shownRows = shownMessages();
        close();
        return shownRows;
      });
    return {
      receive: (event) => {
        if (event.type === "conversation" && event.snapshot.agentId === agent.id) {
          const received = event.snapshot.messages.map((message) => ({
            ...message,
            createdAt: onHostClock(message.createdAt),
          }));
          latest = toAgentMessages(received, agent.id);
          if (chat || !refreshesOnlyTheOpenChat) setMessages(latest);
          setActiveTurnId(event.snapshot.activeTurnId);
        } else if (event.type === "queue-changed" && event.snapshot.agentId === agent.id) setQueue(event.snapshot);
        else if (event.type === "turn-started" || event.type === "turn-progress" || event.type === "turn-completed")
          setLines((current) => noteTurnEvent(current, event, Date.now()));
        flush();
      },
      openChat: () => {
        chat ??= mountChat();
        flush();
        setMessages(latest);
        flush();
      },
      closeChat: () => {
        chat?.close();
        chat = undefined;
      },
      chatOpen: () => chat !== undefined,
      received: (messageId) => latest.some(({ id }) => id === messageId),
      rows,
      steps: (turnId) => chat?.steps(turnId) ?? [],
      liveSteps: (turnId) => lines()[turnId]?.lines.length ?? 0,
      queued: () =>
        presentQueueDeliveries({
          snapshot: queue(),
          activeTurnId: activeTurnId(),
          renderedMessageIds: new Set(shown().map((message) => message.id)),
        }).map((delivery) => delivery.id),
      waits: (deliveryId) =>
        queue()?.deliveries.some(({ id, status }) => id === deliveryId && status === "queued") === true,
      dispose: () => {
        chat?.close();
        dispose();
      },
    };
  });
}
