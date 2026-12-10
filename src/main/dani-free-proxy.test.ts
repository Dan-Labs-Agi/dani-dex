// @vitest-environment node

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { daniFreeBinaryCandidates, resolveDaniFreeBinary } from "./dani-free-proxy";

const folders: string[] = [];

afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function folder(): string {
  const path = mkdtempSync(join(tmpdir(), "dani-free-proxy-"));
  folders.push(path);
  return path;
}

describe("daniFreeBinaryCandidates", () => {
  it("looks beside the app first, then the working tree, then the gateway install", () => {
    const home = folder();
    const candidates = daniFreeBinaryCandidates({
      resourcesPath: "/opt/dani/resources",
      sourceRoot: "/src/dani-dex",
      platform: "linux",
      architecture: "x64",
      home,
    });
    expect(candidates).toEqual([
      "/opt/dani/resources/dani-free/linux/x64/dani-free",
      "/src/dani-dex/resources/dani-free/linux/x64/dani-free",
      join(home, ".dani", "bin", "dani-free"),
    ]);
  });

  it("uses the Windows executable name on Windows", () => {
    const candidates = daniFreeBinaryCandidates({
      resourcesPath: "C:\\dani\\resources",
      sourceRoot: "C:\\src",
      platform: "win32",
      architecture: "x64",
      home: "C:\\Users\\Som",
    });
    expect(candidates[0]?.endsWith("dani-free.exe")).toBe(true);
  });
});

describe("resolveDaniFreeBinary", () => {
  it("returns null when this build ships no router", () => {
    const root = folder();
    expect(resolveDaniFreeBinary({ resourcesPath: root, sourceRoot: root, platform: "linux", home: root })).toBeNull();
  });

  it("finds the router that ships beside the app", () => {
    const root = folder();
    const binary = join(root, "dani-free", "linux", "x64", "dani-free");
    mkdirSync(join(root, "dani-free", "linux", "x64"), { recursive: true });
    writeFileSync(binary, "#!/bin/sh\n");
    expect(resolveDaniFreeBinary({ resourcesPath: root, sourceRoot: root, platform: "linux", home: root })).toBe(binary);
  });
});
