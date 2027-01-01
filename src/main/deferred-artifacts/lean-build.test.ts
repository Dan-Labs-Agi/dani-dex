import { describe, expect, it } from "vitest";
import { readLeanBuildFlag } from "./lean-build";

describe("lean build marker", () => {
  it("is on only when the package says so", () => {
    expect(readLeanBuildFlag(JSON.stringify({ name: "dani-dex", daniDexLean: true }))).toBe(true);
  });

  it("is off for an ordinary package", () => {
    expect(readLeanBuildFlag(JSON.stringify({ name: "dani-dex", version: "0.85.1" }))).toBe(false);
  });

  it("is off when the field is present but not true", () => {
    expect(readLeanBuildFlag(JSON.stringify({ daniDexLean: "yes" }))).toBe(false);
    expect(readLeanBuildFlag(JSON.stringify({ daniDexLean: 1 }))).toBe(false);
  });

  it("is off rather than throwing when the file is not JSON", () => {
    expect(readLeanBuildFlag("not json at all")).toBe(false);
  });
});
