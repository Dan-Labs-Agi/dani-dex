import { describe, expect, it } from "vitest";
import {
  HERMES_INSTALL_STAGES,
  readInstallRecord,
  resumePlan,
  stageAttempts,
  withStageCompleted,
} from "./hermes-install-resume";

const COMMIT = "b200f5bc60e31588ba2cb60e288029c4a54ba5fa";

describe("what an interrupted install remembers", () => {
  it("starts over when there is no record", () => {
    expect(readInstallRecord(null, COMMIT)).toEqual({ commit: COMMIT, completed: [] });
    expect(resumePlan(readInstallRecord(null, COMMIT)).progress).toBe(0);
  });

  it("starts over when the record is for another commit", () => {
    const text = JSON.stringify({ commit: "another", completed: ["prerequisites", "repository"] });
    expect(readInstallRecord(text, COMMIT).completed).toEqual([]);
  });

  it("starts over when the record is unreadable", () => {
    expect(readInstallRecord("{not json", COMMIT).completed).toEqual([]);
  });

  it("keeps the stages a previous attempt finished", () => {
    const text = JSON.stringify({ commit: COMMIT, completed: ["prerequisites", "repository"] });
    expect(readInstallRecord(text, COMMIT).completed).toEqual(["prerequisites", "repository"]);
  });

  it("drops a stage name it does not know", () => {
    const text = JSON.stringify({ commit: COMMIT, completed: ["prerequisites", "not-a-stage"] });
    expect(readInstallRecord(text, COMMIT).completed).toEqual(["prerequisites"]);
  });

  it("does not record a stage twice", () => {
    const once = withStageCompleted({ commit: COMMIT, completed: [] }, "venv");
    expect(withStageCompleted(once, "venv").completed).toEqual(["venv"]);
  });

  it("shows the progress the finished stages are worth, not zero", () => {
    const record = { commit: COMMIT, completed: ["prerequisites", "repository", "venv", "python-deps"] as const };
    const plan = resumePlan({ commit: record.commit, completed: [...record.completed] });
    expect(plan.progress).toBe(65);
    expect(plan.todo.map(({ stage }) => stage)).toEqual(["config", "products", "complete"]);
  });

  it("keeps the shares adding up to a full install", () => {
    const total = HERMES_INSTALL_STAGES.reduce((sum, [, share]) => sum + share, 0);
    expect(total).toBe(100);
  });

  it("retries the stages that reach the network and not the ones that cannot fix themselves", () => {
    expect(stageAttempts("python-deps")).toEqual({ attempts: 3, delaysMs: [2_000, 10_000] });
    expect(stageAttempts("prerequisites").attempts).toBe(1);
    expect(stageAttempts("complete").attempts).toBe(1);
  });
});
