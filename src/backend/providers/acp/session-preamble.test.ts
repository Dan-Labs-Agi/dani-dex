// @vitest-environment node

import { describe, expect, it, vi } from "vitest";
import {
  buildSessionPreamble,
  type PreambleMessage,
  preambleHistory,
  promptWithPreamble,
  SESSION_PREAMBLE_BUDGET_CHARS,
  SESSION_PREAMBLE_LIMIT,
  sessionPreambleOrNothing,
  sessionPreambleParam,
  type ThreadHistory,
} from "./session-preamble";

const options = { limit: 4, budgetChars: 2_000 };

const say = (role: "user" | "assistant", text: string): PreambleMessage => ({ role, text });

describe("session preamble", () => {
  it("carries nothing when the thread has no history", () => {
    expect(buildSessionPreamble([], options)).toBeNull();
  });

  it("keeps the last messages in the order they were said", () => {
    const built = buildSessionPreamble(
      [
        say("user", "one"),
        say("assistant", "two"),
        say("user", "three"),
        say("assistant", "four"),
        say("user", "five"),
      ],
      options,
    );
    expect(built).toContain("User: three");
    expect(built).toContain("Agent: four");
    expect(built).toContain("User: five");
    expect(built).not.toContain("User: one");
    expect(built?.indexOf("User: three")).toBeLessThan(built?.indexOf("Agent: four") ?? -1);
    expect(built?.indexOf("Agent: four")).toBeLessThan(built?.indexOf("User: five") ?? -1);
  });

  it("labels the block as earlier conversation rather than a new request", () => {
    const built = buildSessionPreamble([say("user", "where were we")], options);
    expect(built?.split("\n")[0]).toBe(
      "Earlier conversation in this thread, carried into a new session. It is context, not a new request.",
    );
  });

  it("never carries a tool result or an attachment", () => {
    const built = buildSessionPreamble(
      [
        say("user", "check the build"),
        say("assistant", "[tool] npm run build"),
        say("assistant", "[attachment: report.pdf]"),
        say("assistant", "<tool_result>ok</tool_result>"),
        say("assistant", "the build is green"),
      ],
      options,
    );
    expect(built).toContain("User: check the build");
    expect(built).toContain("Agent: the build is green");
    expect(built).not.toContain("npm run build");
    expect(built).not.toContain("report.pdf");
    expect(built).not.toContain("tool_result");
  });

  it("puts a standing goal first and counts it against the budget", () => {
    const built = buildSessionPreamble([say("user", "keep going")], {
      limit: 4,
      budgetChars: 200,
      goal: "ship the eleven roast fixes",
    });
    expect(built?.split("\n\n")[1]).toBe("Standing goal: ship the eleven roast fixes");
  });

  it("returns nothing rather than a partial block when the budget cannot hold a line", () => {
    expect(
      buildSessionPreamble([say("user", "a message far too long for the budget")], { limit: 4, budgetChars: 20 }),
    ).toBeNull();
  });
});

describe("session preamble fails open", () => {
  it("returns nothing and reports it when the builder throws", () => {
    const report = vi.fn();
    const broken: PreambleMessage[] = [{ role: "user", text: "x" }];
    const first = broken[0];
    if (first)
      Object.defineProperty(first, "text", {
        get: () => {
          throw new Error("unreadable");
        },
      });
    expect(sessionPreambleOrNothing(broken, options, report)).toBeNull();
    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0]?.[0]).toContain("could not be carried");
  });

  it("stays quiet for a thread that simply has no history", () => {
    const report = vi.fn();
    expect(sessionPreambleOrNothing([], options, report)).toBeNull();
    expect(report).not.toHaveBeenCalled();
  });

  it("returns nothing and reports it when history yields nothing usable", () => {
    const report = vi.fn();
    const unusable = [say("assistant", "[tool] ls"), say("assistant", "<tool_result>x</tool_result>")];
    expect(sessionPreambleOrNothing(unusable, options, report)).toBeNull();
    expect(report).toHaveBeenCalledTimes(1);
  });

  it("returns the block when it can be built, without reporting", () => {
    const report = vi.fn();
    expect(sessionPreambleOrNothing([say("user", "hello")], options, report)).toContain("User: hello");
    expect(report).not.toHaveBeenCalled();
  });
});

describe("preamble history", () => {
  it("keeps people and agents and drops everything else", () => {
    const history = preambleHistory([
      { author: "user", text: "fix the picker" },
      { author: "assistant", text: "done" },
      { author: "agent", text: "teammate note" },
      { author: "system", text: "skill routed" },
      { author: "assistant", text: "tool output", itemType: "tool_call" },
      { author: "user", text: "see attached", attachments: [{}] },
      { author: "user", text: "   " },
    ]);
    expect(history).toEqual([
      { role: "user", text: "fix the picker" },
      { role: "assistant", text: "done" },
      { role: "assistant", text: "teammate note" },
    ]);
  });
});

describe("first prompt of a new session", () => {
  const text = (value: string) => ({ type: "text", text: value });

  it("sends exactly today's prompt when there is no preamble", () => {
    const prompt = [{ type: "text", text: "hi" }];
    expect(promptWithPreamble(null, prompt, text)).toBe(prompt);
  });

  it("puts the preamble in front and leaves the prompt's own blocks in order", () => {
    const prompt = [
      { type: "text", text: "hi" },
      { type: "image", data: "x" },
    ];
    const sent = promptWithPreamble("Earlier conversation", prompt, text);
    expect(sent).toHaveLength(3);
    expect(sent[0]).toEqual({ type: "text", text: "Earlier conversation" });
    expect(sent[1]).toBe(prompt[0]);
    expect(sent[2]).toBe(prompt[1]);
    expect(prompt).toHaveLength(2);
  });

  it("has a limit and a budget small enough to send on every new session", () => {
    expect(SESSION_PREAMBLE_LIMIT).toBeGreaterThan(0);
    expect(SESSION_PREAMBLE_BUDGET_CHARS).toBeGreaterThan(1_000);
    expect(SESSION_PREAMBLE_BUDGET_CHARS).toBeLessThan(20_000);
  });
});

describe("the call the turn layer makes", () => {
  const report = vi.fn();
  const agent = { id: "agent-1" };
  const thread = (messages: readonly { author: string; text: string }[]): ThreadHistory => ({
    ensureSnapshot: () => ({ messages }),
  });

  it("hands back the preamble to spread on the session-open params", () => {
    const param = sessionPreambleParam(agent, thread([{ author: "user", text: "hello" }]), "t1", report);
    expect(param.sessionPreamble).toContain("User: hello");
  });

  it("hands back nothing at all when the thread cannot be read", () => {
    const broken: ThreadHistory = {
      ensureSnapshot: () => {
        throw new Error("thread belongs to another agent");
      },
    };
    expect(sessionPreambleParam(agent, broken, "t1", report)).toEqual({});
  });

  it("hands back nothing at all for a thread with no history", () => {
    expect(sessionPreambleParam(agent, thread([]), "t1", report)).toEqual({});
  });
});
