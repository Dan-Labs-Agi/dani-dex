import { describe, expect, it } from "vitest";
import { sentDelivery } from "./sent-delivery";

const delivery = { id: "delivery", recipientAgentId: "recipient", status: "queued", position: 1 } as const;

describe("sent delivery receipts", () => {
  it("reports a steered delivery as running without a queue position", () => {
    expect(sentDelivery(delivery, "steered")).toEqual({
      ...delivery,
      status: "running",
      position: null,
      outcome: "steered",
    });
  });

  it("explains a queued delivery when the recipient queues messages", () => {
    expect(sentDelivery(delivery, "recipient-queues")).toMatchObject({
      ...delivery,
      outcome: "queued",
      queuedBecause: "recipient-queues",
      note: expect.stringContaining("While working"),
    });
  });
});
