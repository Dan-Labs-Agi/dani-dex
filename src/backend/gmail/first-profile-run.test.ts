import { describe, expect, it } from "vitest";
import { runFirstProfile } from "./first-profile-run";
import type { MailboxMessage } from "./mailbox-digest";
import type { GmailMailboxSource } from "./profile-service";

const now = new Date("2026-12-11T12:00:00Z");

const FACTS = [
  "- identity | Somdipto runs Dan Lab and ships Dani-Dex | m1",
  "- chasing | Waiting on a waveguide quote from Winnie Wu | m2",
].join("\n");
const PROFILE = "- You run Dan Lab and ship Dani-Dex. [f1]\n- Winnie Wu owes you a waveguide quote. [f2]";

function source(): GmailMailboxSource {
  const messages: MailboxMessage[] = Array.from({ length: 6 }, (_unused, index) => ({
    id: `id-${index}`,
    threadId: `thread-${index}`,
    from: { name: "Winnie Wu", address: "winnie@aopway.example" },
    to: ["som@example.com"],
    subject: `Waveguide ${index}`,
    date: "2026-12-09T09:00:00Z",
    body: "The 25 degree sample is $500.",
    outgoing: false,
  }));
  return { owner: async () => "som@example.com", messages: async () => messages };
}

function target(overrides: { spoken?: boolean; memories?: string[] } = {}) {
  const memories = [...(overrides.memories ?? [])];
  const posted: string[] = [];
  return {
    memories: async () => memories,
    createMemory: async (text: string) => {
      memories.push(text);
    },
    appendOpeningMessage: async (text: string) => {
      posted.push(text);
    },
    hasSpoken: async () => overrides.spoken ?? false,
    posted,
    saved: memories,
  };
}

const generate = async (prompt: string) => (prompt.includes("<mailbox_digest>") ? FACTS : PROFILE);

describe("first profile run", () => {
  it("saves the facts as memories and posts the opening line", async () => {
    const person = target();
    const result = await runFirstProfile(source(), person, { generate, now: () => now, personName: "Som" });
    expect(result.status).toBe("ready");
    expect(person.saved.filter((memory) => memory.startsWith("From the mailbox read"))).toHaveLength(2);
    expect(person.saved.some((memory) => memory.startsWith("Gmail profile read"))).toBe(true);
    expect(person.posted[0]).toContain("- You run Dan Lab and ship Dani-Dex.");
  });

  it("never reads the mailbox twice", async () => {
    const person = target({ memories: ["Gmail profile read on 2026-12-10 from som@example.com"] });
    let calls = 0;
    const result = await runFirstProfile(source(), person, {
      generate: async () => {
        calls++;
        return "";
      },
      now: () => now,
    });
    expect(result.status).toBe("already");
    expect(calls).toBe(0);
    expect(person.posted).toHaveLength(0);
  });

  it("keeps the facts but drops the greeting when the person already spoke", async () => {
    const person = target({ spoken: true });
    const result = await runFirstProfile(source(), person, { generate, now: () => now });
    expect(result.status).toBe("late");
    expect(person.posted).toHaveLength(0);
    expect(person.saved.filter((memory) => memory.startsWith("From the mailbox read"))).toHaveLength(2);
  });

  it("says nothing when the mailbox has nothing durable", async () => {
    const person = target();
    const result = await runFirstProfile(source(), person, {
      generate: async (prompt) => (prompt.includes("<mailbox_digest>") ? "NONE" : ""),
      now: () => now,
    });
    expect(result.status).toBe("empty");
    expect(person.saved).toHaveLength(0);
    expect(person.posted).toHaveLength(0);
  });
});
