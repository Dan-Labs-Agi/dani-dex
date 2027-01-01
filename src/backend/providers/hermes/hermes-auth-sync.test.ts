import { mkdirSync, mkdtempSync, readFileSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { syncSharedHermesAuth } from "./hermes-auth-sync";

function roots() {
  const base = mkdtempSync(join(tmpdir(), "hermes-auth-"));
  const shared = join(base, "shared");
  const home = join(base, "private");
  mkdirSync(shared);
  mkdirSync(home);
  return { shared, home };
}

describe("syncSharedHermesAuth", () => {
  it("copies a sign-in made in the shared home into the private home, owner-only", () => {
    const { shared, home } = roots();
    writeFileSync(join(shared, "auth.json"), '{"token":"a"}');
    expect(syncSharedHermesAuth(shared, home)).toBe(true);
    expect(readFileSync(join(home, "auth.json"), "utf8")).toBe('{"token":"a"}');
    if (process.platform !== "win32") expect(statSync(join(home, "auth.json")).mode & 0o077).toBe(0);
  });
  it("replaces an older private copy, but never a newer one", () => {
    const { shared, home } = roots();
    writeFileSync(join(shared, "auth.json"), "old-shared");
    writeFileSync(join(home, "auth.json"), "private");
    utimesSync(join(shared, "auth.json"), new Date(1000), new Date(1000));
    utimesSync(join(home, "auth.json"), new Date(2000), new Date(2000));
    expect(syncSharedHermesAuth(shared, home)).toBe(false);
    expect(readFileSync(join(home, "auth.json"), "utf8")).toBe("private");
    utimesSync(join(shared, "auth.json"), new Date(3000), new Date(3000));
    expect(syncSharedHermesAuth(shared, home)).toBe(true);
    expect(readFileSync(join(home, "auth.json"), "utf8")).toBe("old-shared");
  });
  it("does nothing without a shared file or when both homes are the same", () => {
    const { shared, home } = roots();
    expect(syncSharedHermesAuth(shared, home)).toBe(false);
    writeFileSync(join(shared, "auth.json"), "x");
    expect(syncSharedHermesAuth(shared, shared)).toBe(false);
  });
});
