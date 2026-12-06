import { describe, expect, it } from "vitest";
import { isMeasured, ratchetProblems } from "./file-size-ratchet";

describe("file size ratchet", () => {
  it("lets a file under the limit pass", () => {
    expect(ratchetProblems(new Map([["src/a.ts", 1_500]]), {})).toEqual([]);
  });

  it("fails a new file over the limit", () => {
    expect(ratchetProblems(new Map([["src/a.ts", 1_501]]), {})).toHaveLength(1);
  });

  it("lets a listed file stay or shrink but not grow", () => {
    const baseline = { "src/big.ts": 8_000 };
    expect(ratchetProblems(new Map([["src/big.ts", 8_000]]), baseline)).toEqual([]);
    expect(ratchetProblems(new Map([["src/big.ts", 7_000]]), baseline)).toEqual([]);
    expect(ratchetProblems(new Map([["src/big.ts", 8_001]]), baseline)).toHaveLength(1);
  });

  it("measures source files and skips vendored and translated ones", () => {
    expect(isMeasured("src/backend/a.ts")).toBe(true);
    expect(isMeasured("packages/whatsapp/vendor/baileys/src/a.ts")).toBe(false);
    expect(isMeasured("README.md")).toBe(false);
  });
});
