import { describe, expect, it } from "vitest";
import { visibleDevelopmentCode } from "./central-auth-records";

describe("visibleDevelopmentCode", () => {
  it("hides the code in a packaged app even if the server sends one", () => {
    expect(visibleDevelopmentCode("ABCD-EFGH", false)).toBeUndefined();
  });
  it("shows it only in development", () => {
    expect(visibleDevelopmentCode("ABCD-EFGH", true)).toBe("ABCD-EFGH");
  });
  it("returns nothing when there is no code", () => {
    expect(visibleDevelopmentCode(undefined, true)).toBeUndefined();
  });
});
