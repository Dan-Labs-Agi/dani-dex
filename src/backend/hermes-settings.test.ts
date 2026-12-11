import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ensureUserExternalSkillsDir,
  hermesEndpointSettings,
  hermesIsolationEnvironment,
  hermesSettingsEnvironment,
  unsetManagedSettings,
} from "./hermes-settings";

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

describe("ensureUserExternalSkillsDir", () => {
  it("creates the file when there is none", () => {
    const path = config(null);
    expect(ensureUserExternalSkillsDir(path, "/s")).toBe(true);
    expect(readFileSync(path, "utf8")).toContain("- /s");
  });

  it("keeps comments, other keys and the user's own folders", () => {
    const path = config("# mine\nmodel: x\nskills:\n  external_dirs:\n    - /mine\n");
    expect(ensureUserExternalSkillsDir(path, "/s")).toBe(true);
    const text = readFileSync(path, "utf8");
    expect(text).toContain("# mine");
    expect(text).toContain("model: x");
    expect(text).toContain("- /mine");
    expect(text).toContain("- /s");
  });

  it("changes nothing when the folder is already listed, and again on a second call", () => {
    const path = config("skills:\n  external_dirs:\n    - /s\n");
    expect(ensureUserExternalSkillsDir(path, "/s")).toBe(false);
    const other = config(null);
    ensureUserExternalSkillsDir(other, "/s");
    expect(ensureUserExternalSkillsDir(other, "/s")).toBe(false);
  });

  it("leaves a file it cannot read as a map alone", () => {
    const list = config("- a\n- b\n");
    expect(ensureUserExternalSkillsDir(list, "/s")).toBe(false);
    expect(readFileSync(list, "utf8")).toBe("- a\n- b\n");
    const broken = config("a: [unclosed\n");
    expect(ensureUserExternalSkillsDir(broken, "/s")).toBe(false);
  });
});

describe("hermesIsolationEnvironment", () => {
  it("gives the app its own HERMES_HOME with the skills folder listed, and keeps the shared root", () => {
    const directory = mkdtempSync(join(tmpdir(), "hermes-isolation-"));
    const result = hermesIsolationEnvironment({}, directory);
    expect(result.HERMES_HOME).toBe(join(directory, "hermes-home"));
    expect(result.DANI_HERMES_ROOT).toBeTruthy();
    expect(result.DANI_HERMES_ROOT).not.toBe(result.HERMES_HOME);
    expect(readFileSync(join(directory, "hermes-home", "config.yaml"), "utf8")).toContain(".agents/skills");
  });

  it("never touches the user's own Hermes config", () => {
    const user = config("model: mine\n");
    const directory = mkdtempSync(join(tmpdir(), "hermes-isolation-"));
    hermesIsolationEnvironment({ HERMES_HOME_UNRELATED: "x" }, directory);
    expect(readFileSync(user, "utf8")).toBe("model: mine\n");
  });

  it("respects a HERMES_HOME that was set outside the app, and does nothing without a state directory", () => {
    const directory = mkdtempSync(join(tmpdir(), "hermes-isolation-"));
    expect(hermesIsolationEnvironment({ HERMES_HOME: "/elsewhere" }, directory)).toEqual({});
    expect(hermesIsolationEnvironment({}, undefined)).toEqual({});
  });
});

describe("hermesSettingsEnvironment endpoints", () => {
  it("writes the saved endpoints into the managed config on every launch", () => {
    const home = mkdtempSync(join(tmpdir(), "hermes-home-"));
    const state = mkdtempSync(join(tmpdir(), "hermes-state-"));
    const endpoint = { name: "openrouter-ds31", baseUrl: "https://openrouter.ai/api/v1", apiKey: "k-1" };
    const environment = hermesSettingsEnvironment({ HERMES_HOME: home }, state, [endpoint]);
    const folder = environment.HERMES_MANAGED_DIR;
    if (folder === undefined) throw new Error("expected a managed dir");
    const content = readFileSync(join(folder, "config.yaml"), "utf8");
    expect(content).toMatch(/^providers:\n {2}openrouter-ds31:\n/mu);
    expect(content).toContain("custom_providers:");
    expect(content).toContain("api_key: k-1");
    const without = hermesSettingsEnvironment({ HERMES_HOME: home }, state, []);
    expect(without.HERMES_MANAGED_DIR).not.toBe(folder);
  });
});

describe("hermesEndpointSettings", () => {
  it("declares the models a named endpoint serves, so the harness lists them", () => {
    const settings = hermesEndpointSettings([
      { name: "Dani Auto", baseUrl: "http://127.0.0.1:4191/v1", apiKey: "dani", models: ["dani-auto"] },
    ]);
    expect(settings.providers).toEqual({
      "Dani Auto": {
        name: "Dani Auto",
        base_url: "http://127.0.0.1:4191/v1",
        api: "http://127.0.0.1:4191/v1",
        api_key: "dani",
        models: ["dani-auto"],
      },
    });
    expect(settings.custom_providers).toEqual([
      {
        name: "Dani Auto",
        base_url: "http://127.0.0.1:4191/v1",
        api_mode: "chat_completions",
        api_key: "dani",
        models: ["dani-auto"],
      },
    ]);
  });

  it("leaves the models key out for an endpoint that declares none", () => {
    const settings = hermesEndpointSettings([{ name: "Mine", baseUrl: "http://x/v1", apiKey: null }]);
    expect(settings.providers).toEqual({ Mine: { name: "Mine", base_url: "http://x/v1", api: "http://x/v1" } });
  });

  it("writes nothing at all when there are no endpoints", () => {
    expect(hermesEndpointSettings([])).toEqual({});
  });
});

describe("hermesEndpointSettings for an endpoint the app owns", () => {
  it("writes it to the legacy list only, so the harness reports one identity per model", () => {
    const settings = hermesEndpointSettings([
      { name: "Dani Free", baseUrl: "http://127.0.0.1:4191/v1", apiKey: "dani", models: ["dani-free"], legacyOnly: true },
    ]);
    expect(settings.providers).toBeUndefined();
    expect(settings.custom_providers).toEqual([
      {
        name: "Dani Free",
        base_url: "http://127.0.0.1:4191/v1",
        api_mode: "chat_completions",
        api_key: "dani",
        models: ["dani-free"],
      },
    ]);
  });

  it("still writes both shapes when the app owns only some of the endpoints", () => {
    const settings = hermesEndpointSettings([
      { name: "Mine", baseUrl: "http://x/v1", apiKey: null },
      { name: "Dani Free", baseUrl: "http://127.0.0.1:4191/v1", apiKey: "dani", models: ["dani-free"], legacyOnly: true },
    ]);
    expect(Object.keys(settings.providers as Record<string, unknown>)).toEqual(["Mine"]);
    expect((settings.custom_providers as Array<{ name: string }>).map((entry) => entry.name)).toEqual([
      "Mine",
      "Dani Free",
    ]);
  });
});
