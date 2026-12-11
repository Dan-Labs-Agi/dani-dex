import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ensureModelDefault } from "./hermes-model-default";

const file = (text?: string) => {
  const path = join(mkdtempSync(join(tmpdir(), "hermes-model-")), "config.yaml");
  if (text !== undefined) writeFileSync(path, text);
  return path;
};

describe("ensureModelDefault", () => {
  it("adds model.default to a config that has only the skills block, keeping the skills block", () => {
    const path = file("skills:\n  external_dirs:\n    - /s\n");
    expect(ensureModelDefault(path, "m1")).toBe(true);
    const text = readFileSync(path, "utf8");
    expect(text).toContain("default: m1");
    expect(text).toContain("- /s");
  });
  it("creates the file when there is none", () => {
    const path = file();
    expect(ensureModelDefault(path, "m1")).toBe(true);
    expect(readFileSync(path, "utf8")).toContain("default: m1");
  });
  it("keeps a model the user set, in either form", () => {
    const map = file("model:\n  default: mine\n");
    expect(ensureModelDefault(map, "m1")).toBe(false);
    expect(readFileSync(map, "utf8")).toContain("mine");
    const short = file("model: mine\n");
    expect(ensureModelDefault(short, "m1")).toBe(false);
  });
  it("fills an empty model map without touching other model keys", () => {
    const path = file("model:\n  provider: custom\n");
    expect(ensureModelDefault(path, "m1")).toBe(true);
    const text = readFileSync(path, "utf8");
    expect(text).toContain("provider: custom");
    expect(text).toContain("default: m1");
  });
  it("leaves a file it cannot read as a map alone", () => {
    const broken = file("a: [unclosed\n");
    expect(ensureModelDefault(broken, "m1")).toBe(false);
    expect(readFileSync(broken, "utf8")).toBe("a: [unclosed\n");
  });
});
