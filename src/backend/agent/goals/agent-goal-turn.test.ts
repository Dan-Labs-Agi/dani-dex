import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ConversationSnapshot, QueueDelivery } from "@dani-dex/contracts/ipc";
import { describe, expect, it } from "vitest";
import type { DeliveryContext } from "../../stores/mailbox-store";
import { deliveryPromptInput } from "../delivery/delivery-content";
import {
  clearAgentGoal,
  clearedGoalAnswerText,
  clearedGoalNote,
  goalAnswerText,
  goalPromptBlock,
  parseGoalCommand,
  readAgentGoal,
  writeAgentGoal,
} from "./agent-goal";

const AGENT = "agent-goal-turn";
const NOW = new Date("2026-12-11T12:00:00.000Z");

const snapshot: ConversationSnapshot = {
  agentId: AGENT,
  threadId: null,
  activeTurnId: null,
  revision: 0,
  messages: [],
};

function delivery(id: string, text: string): QueueDelivery {
  return {
    id,
    messageId: `msg-${id}`,
    recipientAgentId: AGENT,
    sender: { kind: "user" },
    text,
    attachments: [],
    replyToMessageId: null,
    status: "queued",
    position: 0,
    turnId: null,
    error: null,
    createdAt: NOW.toISOString(),
  };
}

/**
 * One turn, assembled by the app's own deliveryPromptInput. The goal comes from the agent's workspace file every
 * time, which is what makes this a turn-boundary test rather than a variable in memory.
 */
async function turn(workspacePath: string, id: string, text: string, carriesTools: boolean): Promise<string> {
  const command = parseGoalCommand(text);
  const goalText = command?.kind === "set" ? command.text : undefined;
  let goalBlock: string | undefined;
  if (command?.kind === "clear") {
    await clearAgentGoal(workspacePath);
    goalBlock = clearedGoalNote();
  } else {
    const goal = await readAgentGoal(workspacePath);
    if (goal) goalBlock = goalPromptBlock(goal, { carriesTools, now: NOW, showing: command?.kind === "show" });
  }
  const context: DeliveryContext = { delivery: delivery(id, text), managedAttachments: [] };
  const items = deliveryPromptInput(context, {
    agentNames: new Map([[AGENT, "Dani"]]),
    snapshot,
    routineRun: null,
    goalBlock,
    goalText,
  });
  return items
    .filter((item): item is { type: "text"; text: string } => item.type === "text")
    .map((item) => item.text)
    .join("\n");
}

describe("a goal across a turn boundary", () => {
  it("is set on turn one and still in the assembled prompt on turn two", async () => {
    const dir = await mkdtemp(join(tmpdir(), "goal-turn-"));
    try {
      // Turn one: the person sets the goal. Same parse, same file write the scheduler does.
      const setCommand = parseGoalCommand("/goal ship the release notes by Friday");
      expect(setCommand).toEqual({ kind: "set", text: "ship the release notes by Friday" });
      if (setCommand?.kind === "set") await writeAgentGoal(dir, setCommand.text, NOW);
      const first = await turn(dir, "delivery-1", "/goal ship the release notes by Friday", false);
      expect(first).toContain("<openbot_goal>");
      expect(first).toContain("ship the release notes by Friday");
      // The command itself is not handed to the model as a request.
      expect(first).not.toContain("/goal");

      // Turn two is a different delivery, and it reads the goal back from the file.
      const second = await turn(dir, "delivery-2", "what should I do next?", false);
      expect(second).toContain("<openbot_goal>");
      expect(second).toContain("ship the release notes by Friday");
      expect(second).toContain("set under a minute ago");
      expect(second).toContain("every later turn");
      expect(second).toContain("carries no tools");
      // The person's own words are still in the turn; the block is added, not substituted.
      expect(second).toContain("what should I do next?");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("shows the goal with its age when the person asks to see it", async () => {
    const dir = await mkdtemp(join(tmpdir(), "goal-turn-"));
    try {
      await writeAgentGoal(dir, "ship the release notes", new Date(NOW.getTime() - 135 * 60_000));
      const shown = await turn(dir, "delivery-3", "/goal", true);
      expect(shown).toContain("Goal: ship the release notes (standing 2 h 15 m)");
      expect(shown).not.toContain("carries no tools");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("clears the goal and stops carrying it on the next turn", async () => {
    const dir = await mkdtemp(join(tmpdir(), "goal-turn-"));
    try {
      await writeAgentGoal(dir, "ship the release notes", NOW);
      const cleared = await turn(dir, "delivery-4", "/goal clear", false);
      expect(cleared).toContain("cleared their standing goal");
      expect(await readAgentGoal(dir)).toBeNull();
      const after = await turn(dir, "delivery-5", "what should I do next?", false);
      expect(after).not.toContain("<openbot_goal>");
      expect(after).not.toContain("ship the release notes");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("carries no goal block when there is no goal", async () => {
    const dir = await mkdtemp(join(tmpdir(), "goal-turn-"));
    try {
      const plain = await turn(dir, "delivery-6", "what should I do next?", true);
      expect(plain).not.toContain("<openbot_goal>");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("answers the app gives without a model turn", () => {
  const goal = { text: "ship the release notes", setAt: new Date(NOW.getTime() - 135 * 60_000).toISOString() };

  it("shows the goal and its age", () => {
    expect(goalAnswerText(goal, NOW)).toBe("Goal: ship the release notes (standing 2 h 15 m)");
  });

  it("says plainly when there is no goal to show", () => {
    expect(goalAnswerText(null, NOW)).toContain("No goal is set.");
  });

  it("confirms a clear only when there was a goal", () => {
    expect(clearedGoalAnswerText(true)).toBe("Goal cleared.");
    expect(clearedGoalAnswerText(false)).toBe("No goal was set.");
  });
});
