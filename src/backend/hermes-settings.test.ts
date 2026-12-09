import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { unsetManagedSettings } from "./hermes-settings";

function config(text: string | null): string {
  const path = join(mkdtempSync(join(tmpdir(), "hermes-settings-")), "config.yaml");
  if (text !== null) writeFileSync(path, text);
  return path;
}

describe("unsetManagedSettings", () => {
  it("points the harness at the dani-dex skills folder when nothing is set", () => {
    expect(unsetManagedSettings(config(null), "/home/dani/.agents/skills")?.skills).toEqual({
      external_dirs: ["/home/dani/.agents/skills"],
    });
  });

  it("treats the default empty list as unset", () => {
    expect(unsetManagedSettings(config("skills:\n  external_dirs: []\n"), "/s")?.skills).toEqual({
      external_dirs: ["/s"],
    });
  });

  it("leaves a folder list the user filled in alone", () => {
    const result = unsetManagedSettings(config("skills:\n  external_dirs:\n    - /mine\n"), "/s");
    expect(result?.skills).toBeUndefined();
    expect(result?.agent?.coding_context).toBe("focus");
  });

  it("returns null for a config it cannot read as a map", () => {
    expect(unsetManagedSettings(config("- just\n- a list\n"), "/s")).toBeNull();
  });
});
