import { describe, expect, it, vi } from "vitest";
import { saveEntriesOnce } from "./context-import-save";

describe("saveEntriesOnce", () => {
  it("skips texts the agent already has and counts them as saved", async () => {
    const create = vi.fn(async (_text: string) => {});
    const failed = await saveEntriesOnce(async () => ["Uses Linux"], create, ["Uses Linux", "Builds Dani-Dex"]);
    expect(failed).toEqual([]);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith("Builds Dani-Dex");
  });

  it("returns only the texts that failed and keeps going after a failure", async () => {
    const create = vi.fn(async (text: string) => {
      if (text === "Bad entry") throw new Error("Offline");
    });
    const failed = await saveEntriesOnce(async () => [], create, ["Good entry", "Bad entry", "Another good"]);
    expect(failed).toEqual(["Bad entry"]);
    expect(create).toHaveBeenCalledTimes(3);
  });
});
