import type { QueuedMessageReceipt } from "@dani-dex/contracts/ipc";

export type AgentMessageSteer =
  | "steered"
  | "recipient-queues"
  | "provider-unsupported"
  | "routine-run"
  | "steer-failed"
  | null;

type SentDelivery = QueuedMessageReceipt["deliveries"][number] & {
  outcome?: "steered" | "queued";
  queuedBecause?: Exclude<AgentMessageSteer, "steered" | null>;
  note?: string;
};

const RECIPIENT_QUEUES_NOTE =
  "The recipient's While working setting is Queue, so the message waits for its next turn. The user can set it to Steer.";

export function sentDelivery(
  delivery: QueuedMessageReceipt["deliveries"][number],
  steer: AgentMessageSteer,
): SentDelivery {
  if (steer === "steered") return { ...delivery, status: "running", position: null, outcome: "steered" };
  if (delivery.status !== "queued") return delivery;
  if (steer === "recipient-queues")
    return { ...delivery, outcome: "queued", queuedBecause: steer, note: RECIPIENT_QUEUES_NOTE };
  return { ...delivery, outcome: "queued", ...(steer ? { queuedBecause: steer } : {}) };
}
