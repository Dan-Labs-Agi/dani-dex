import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  clearAgentGoal,
  clearedGoalNote,
  goalAge,
  goalLine,
  goalFilePath,
  goalPromptBlock,
  parseGoalCommand,
  readAgentGoal,
  writeAgentGoal,
} from "./agent-goal";

const NOW = new Date("2026-12-11T12:00:00.000Z");

describe("parseGoalCommand", () => {
  it("reads a goal after /goal", () => {
    expect(parseGoalCommand("/goal ship the release notes by Friday")).toEqual({
      kind: "set",
      text: "ship the release notes by Friday",
    });
  });

  it("keeps a multi-line goal whole", () => {
    expect(parseGoalCommand("/goal first line\nsecond line")).toEqual({
      kind: "set",
      text: "first line\nsecond line",
    });
  });

  it("reads /goal on its own as a request to see the goal", () => {
    expect(parseGoalCommand("/goal")).toEqual({ kind: "show" });
    expect(parseGoalCommand("  /goal  ")).toEqual({ kind: "show" });
  });

  it("reads the clear words as a clear", () => {
    for (const word of ["clear", "stop", "done", "off", "cancel", "CLEAR"]) {
      expect(parseGoalCommand(`/goal ${word}`)).toEqual({ kind: "clear" });
    }
  });

  it("leaves every other message alone", () => {
    expect(parseGoalCommand("what is my goal?")).toBeNull();
    expect(parseGoalCommand("/goalkeeper is a sport")).toBeNull();
    expect(parseGoalCommand("please /goal this")).toBeNull();
    expect(parseGoalCommand("")).toBeNull();
  });
});

describe("goalAge", () => {
  it("counts minutes, hours and days the way a person reads them", () => {
    const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
    expect(goalAge(ago(20_000), NOW)).toBe("under a minute");
    expect(goalAge(ago(45 * 60_000), NOW)).toBe("45 m");
    expect(goalAge(ago(2 * 3_600_000), NOW)).toBe("2 h");
    expect(goalAge(ago((2 * 60 + 15) * 60_000), NOW)).toBe("2 h 15 m");
    expect(goalAge(ago(3 * 86_400_000), NOW)).toBe("3 d");
    expect(goalAge(ago((3 * 86_400 + 4 * 3_600) * 1_000), NOW)).toBe("3 d 4 h");
  });
});

describe("goalPromptBlock", () => {
  const goal = { text: "ship the release notes", setAt: new Date(NOW.getTime() - 135 * 60_000).toISOString() };

  it("names the goal, its age, and that it carries to later turns", () => {
    const block = goalPromptBlock(goal, { carriesTools: true, now: NOW });
    expect(block).toContain("<openbot_goal>");
    expect(block).toContain("ship the release notes");
    expect(block).toContain("set 2 h 15 m ago");
    expect(block).toContain("every later turn");
    expect(block).not.toContain("carries no tools");
  });

  it("says on its face that a route without tools may only reason and report", () => {
    const block = goalPromptBlock(goal, { carriesTools: false, now: NOW });
    expect(block).toContain("carries no tools");
    expect(block).toContain("you may only reason about this goal, report progress");
    expect(block).toContain("Never state or imply that you did any of it.");
  });

  it("gives the exact line to answer when the person asked to see the goal", () => {
    const block = goalPromptBlock(goal, { carriesTools: true, now: NOW, showing: true });
    expect(block).toContain(`word for word: ${goalLine(goal, NOW)}`);
    expect(goalLine(goal, NOW)).toBe("Goal: ship the release notes (standing 2 h 15 m)");
  });
});

describe("the goal file", () => {
  it("survives a write and a read, and a clear removes it", async () => {
    const dir = await mkdtemp(join(tmpdir(), "agent-goal-"));
    try {
      expect(await readAgentGoal(dir)).toBeNull();
      const written = await writeAgentGoal(dir, "  ship the release notes  ", NOW);
      expect(written).toEqual({ text: "ship the release notes", setAt: NOW.toISOString() });
      expect(await readAgentGoal(dir)).toEqual(written);
      expect(await clearAgentGoal(dir)).toBe(true);
      expect(await readAgentGoal(dir)).toBeNull();
      expect(await clearAgentGoal(dir)).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("reads a damaged file as no goal rather than failing the turn", async () => {
    const dir = await mkdtemp(join(tmpdir(), "agent-goal-"));
    try {
      const { mkdir, writeFile } = await import("node:fs/promises");
      await mkdir(join(dir, ".dani"), { recursive: true });
      await writeFile(join(dir, ".dani", "goal.json"), "{not json", "utf8");
      expect(await readAgentGoal(dir)).toBeNull();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("clearedGoalNote", () => {
  it("tells the agent to confirm the clear and stop", () => {
    const note = clearedGoalNote();
    expect(note).toContain("cleared their standing goal");
    expect(note).toContain("Do not continue the work");
  });
});

describe("goalFilePath", () => {
  it("is where the writer puts the goal and the reader looks for it", async () => {
    const workspace = await mkdtemp(join(tmpdir(), "agent-goal-path-"));
    try {
      const path = goalFilePath(workspace);
      expect(path.startsWith(workspace)).toBe(true);
      await writeAgentGoal(workspace, "ship the release notes", NOW);
      const written = JSON.parse(await readFile(path, "utf8")) as { text: string };
      expect(written.text).toBe("ship the release notes");
      expect((await readAgentGoal(workspace))?.text).toBe("ship the release notes");
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });
});
