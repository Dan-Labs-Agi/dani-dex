import { describe, expect, it } from "vitest";
import type { MailboxMessage } from "./mailbox-digest";
import { extractGmailProfile, hasProfileMarker, type GmailMailboxSource, profileMemoryMarker } from "./profile-service";

const now = new Date("2026-12-11T12:00:00Z");

function message(index: number): MailboxMessage {
  return {
    id: `id-${index}`,
    threadId: `thread-${index}`,
    from: { name: "Winnie Wu", address: "winnie@aopway.example" },
    to: ["somdiptonandy@example.com"],
    subject: `Waveguide samples ${index}`,
    date: "2026-12-09T09:00:00Z",
    body: "The 25 degree sample is $500 and ships in four weeks.",
    outgoing: false,
  };
}

function source(count = 8): GmailMailboxSource {
  return {
    owner: async () => "somdiptonandy@example.com",
    messages: async () => Array.from({ length: count }, (_unused, index) => message(index)),
  };
}

const FACTS = [
  "- identity | Somdipto runs Dan Lab and is shipping Dani-Dex | m1",
  "- person | Winnie Wu at Aopway supplies the waveguide | m2",
  "- chasing | Waiting on the waveguide quote from Winnie Wu | m3",
].join("\n");

const PROFILE = ["- You run Dan Lab and are shipping Dani-Dex. [f1]", "- Winnie Wu at Aopway is quoting you a waveguide. [f2,f3]"].join(
  "\n",
);

describe("gmail profile service", () => {
  it("turns a mailbox into a profile whose lines trace back to messages", async () => {
    const prompts: string[] = [];
    const result = await extractGmailProfile(source(), {
      now: () => now,
      generate: async (prompt) => {
        prompts.push(prompt);
        return prompts.length === 1 ? FACTS : PROFILE;
      },
    });
    expect(result.status).toBe("ready");
    expect(result.profile?.lines).toHaveLength(2);
    expect(result.profile?.firstMessage).toContain("- You run Dan Lab and are shipping Dani-Dex.");
    expect(result.profile?.evidence[1]).toBe("id-0");
    expect(prompts[0]).toContain("<mailbox_digest>");
    expect(prompts[1]).toContain("f2 (person)");
  });

  it("refuses a profile line whose fact was rejected", async () => {
    const result = await extractGmailProfile(source(), {
      now: () => now,
      generate: async (prompt) =>
        prompt.includes("<mailbox_digest>")
          ? FACTS
          : ["- You run Dan Lab. [f1]", "- You met the president last year. [f7]"].join("\n"),
    });
    expect(result.status).toBe("ready");
    expect(result.profile?.lines).toEqual([{ text: "You run Dan Lab.", facts: [1] }]);
    expect(result.dropped.join("\n")).toContain("president");
  });

  it("reports empty rather than inventing when no fact cites real mail", async () => {
    const result = await extractGmailProfile(source(), {
      now: () => now,
      generate: async (prompt) => (prompt.includes("<mailbox_digest>") ? "- identity | Invented | m99" : PROFILE),
    });
    expect(result.status).toBe("empty");
    expect(result.profile).toBeNull();
  });

  it("does not read a mailbox with almost nothing in it", async () => {
    let calls = 0;
    const result = await extractGmailProfile(source(2), {
      now: () => now,
      generate: async () => {
        calls++;
        return FACTS;
      },
    });
    expect(result.status).toBe("empty");
    expect(calls).toBe(0);
  });

  it("surfaces a provider failure instead of a half profile", async () => {
    const result = await extractGmailProfile(source(), {
      now: () => now,
      generate: async () => {
        throw new Error("usage limit reached");
      },
    });
    expect(result.status).toBe("failed");
    expect(result.error).toBe("usage limit reached");
    expect(result.profile).toBeNull();
  });

  it("keeps one read marker per mailbox", () => {
    const marker = profileMemoryMarker("somdiptonandy@example.com", "2026-12-11");
    expect(hasProfileMarker(["something else", marker])).toBe(true);
    expect(hasProfileMarker(["something else"])).toBe(false);
  });
});
