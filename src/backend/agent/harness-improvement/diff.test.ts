import { describe, expect, it } from "vitest";
import { unifiedDiff } from "./diff";

describe("unifiedDiff", () => {
  it("shows a removed line and an added line", () => {
    const diff = unifiedDiff("one\ntwo", "one\nthree");
    expect(diff).toContain("-two");
    expect(diff).toContain("+three");
    expect(diff).toContain(" one");
  });

  it("shows only additions when the old text is empty", () => {
    const diff = unifiedDiff("", "new rule");
    expect(diff).toContain("+new rule");
    expect(diff).not.toContain("-new rule");
  });
});
