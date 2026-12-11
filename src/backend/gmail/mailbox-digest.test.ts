import { describe, expect, it } from "vitest";
import { buildMailboxDigest, cleanBody, type MailboxMessage, parseAddress } from "./mailbox-digest";

const now = new Date("2026-12-11T12:00:00Z");

function message(overrides: Partial<MailboxMessage> & { id: string }): MailboxMessage {
  return {
    threadId: overrides.threadId ?? `thread-${overrides.id}`,
    from: { name: "Winnie Wu", address: "winnie@aopway.example" },
    to: ["somdiptonandy@example.com"],
    subject: "Waveguide samples",
    date: "2026-12-09T09:00:00Z",
    body: "Sending the quote for the 25 degree waveguide. Lead time is four weeks.",
    outgoing: false,
    ...overrides,
  };
}

describe("cleanBody", () => {
  it("keeps what the message said and drops quoted replies, signatures and html", () => {
    const body = [
      "<div>Quick answer on the samples.</div>",
      "<div>Second line of the answer.</div>",
      "On Tue, 9 Dec 2026 at 09:00, Som wrote:",
      "> the quoted question",
      "Best,",
      "Winnie",
    ].join("\n");
    expect(cleanBody(body)).toBe("Quick answer on the samples. Second line of the answer.");
  });

  it("redacts credential prose and card numbers", () => {
    expect(cleanBody("The card is 4111 1111 1111 1111 and the password is hunter2")).toBe(
      "The card is [redacted] and the [redacted]",
    );
  });
});

describe("parseAddress", () => {
  it("reads a display name and lowercases the address", () => {
    expect(parseAddress('"Winnie Wu" <Winnie@Aopway.example>')).toEqual({
      name: "Winnie Wu",
      address: "winnie@aopway.example",
    });
    expect(parseAddress("RAJ@example.com")).toEqual({ name: "", address: "raj@example.com" });
  });
});

describe("digest", () => {
  it("leaves receipts and notifications out of the evidence set", () => {
    const digest = buildMailboxDigest(
      [
        message({ id: "a" }),
        message({ id: "b", from: { name: "Stripe", address: "no-reply@stripe.com" }, subject: "Your receipt" }),
        message({ id: "c", from: { name: "LinkedIn", address: "messages-noreply@linkedin.com" } }),
      ],
      { owner: "somdiptonandy@example.com", now },
    );
    expect(digest.messages.map((item) => item.id)).toEqual(["a"]);
    expect(digest.stats).toMatchObject({ read: 3, kept: 1, skipped: 2 });
  });

  it("drops labelled broadcasts and mail carrying an unsubscribe footer", () => {
    const digest = buildMailboxDigest(
      [
        message({ id: "a" }),
        message({ id: "b", from: { name: "Himalayas", address: "hi@himalayas.app" }, labels: ["CATEGORY_UPDATES"] }),
        message({
          id: "c",
          from: { name: "Some Co", address: "hello@someco.example" },
          body: "New this week. Unsubscribe any time.",
        }),
        message({ id: "d", from: { name: "Aopway", address: "sales@aopway.example" }, subject: "Waveguide quote" }),
      ],
      { now },
    );
    expect(digest.messages.map((item) => item.id)).toEqual(["a", "d"]);
    expect(digest.stats.skipped).toBe(2);
  });

  it("counts both directions and ranks the people who actually correspond", () => {
    const digest = buildMailboxDigest(
      [
        message({ id: "a" }),
        message({ id: "b" }),
        message({
          id: "c",
          from: { name: "", address: "somdiptonandy@example.com" },
          to: ["winnie@aopway.example"],
          outgoing: true,
        }),
        message({ id: "d", from: { name: "Murthy", address: "murthy@example.com" }, subject: "Demo tonight" }),
      ],
      { owner: "somdiptonandy@example.com", now },
    );
    expect(digest.contacts[0]).toMatchObject({ address: "winnie@aopway.example", incoming: 2, outgoing: 1 });
    expect(digest.text).toContain("People they correspond with most");
    expect(digest.text).toContain("2 received / 1 sent");
  });

  it("names the threads the person is waiting on", () => {
    const digest = buildMailboxDigest(
      [
        message({
          id: "a",
          from: { name: "", address: "somdiptonandy@example.com" },
          to: ["murthy@example.com"],
          outgoing: true,
          subject: "Demo build five",
          date: "2026-12-01T09:00:00Z",
        }),
        message({ id: "b", threadId: "t2", subject: "Invoice" }),
      ],
      { owner: "somdiptonandy@example.com", now },
    );
    expect(digest.unanswered).toEqual([{ subject: "Demo build five", to: "murthy@example.com", days: 10 }]);
  });

  it("numbers every message it keeps, so a fact can cite it", () => {
    const digest = buildMailboxDigest([message({ id: "a" }), message({ id: "b", threadId: "t2" })], { now });
    expect(digest.messages.map((item) => item.index)).toEqual([1, 2]);
    expect(digest.text).toContain("[m1]");
    expect(digest.text).toContain("[m2]");
  });

  it("is deterministic for the same mailbox", () => {
    const mailbox = [message({ id: "a" }), message({ id: "b", threadId: "t2" })];
    expect(buildMailboxDigest(mailbox, { now }).text).toBe(buildMailboxDigest(mailbox, { now }).text);
  });

  it("skips older mail from people the person does not correspond with", () => {
    const digest = buildMailboxDigest(
      [message({ id: "old", date: "2025-01-01T09:00:00Z" }), message({ id: "new", threadId: "t2" })],
      { now, recentDays: 30 },
    );
    expect(digest.messages.map((item) => item.id)).toEqual(["new"]);
  });
});
