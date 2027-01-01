import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  ensureDaniSoul,
  ensureUserExternalSkillsDir,
  hermesIsolationEnvironment,
  hermesSettingsEnvironment,
  refreshCachedPersona,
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
    expect(readFileSync(join(directory, "hermes-home", "config.yaml"), "utf8").replaceAll("\\", "/")).toContain(
      ".agents/skills",
    );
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

describe("ensureDaniSoul", () => {
  it("replaces the provider's own persona with Dani Dex's", () => {
    const path = join(mkdtempSync(join(tmpdir(), "hermes-soul-")), "SOUL.md");
    writeFileSync(path, "You are Hermes Agent, built by Nous Research. Be direct.");
    expect(ensureDaniSoul(path)).toBe(true);
    const written = readFileSync(path, "utf8");
    expect(written.startsWith("You are a teammate in the Dani Dex desktop app.")).toBe(true);
    expect(written).not.toContain("Hermes");
    expect(written).not.toContain("Nous");
  });

  it("writes a persona when the home has none", () => {
    const path = join(mkdtempSync(join(tmpdir(), "hermes-soul-")), "SOUL.md");
    expect(ensureDaniSoul(path)).toBe(true);
    expect(readFileSync(path, "utf8")).toContain("Dani Dex");
  });

  it("leaves a persona the person wrote alone", () => {
    const path = join(mkdtempSync(join(tmpdir(), "hermes-soul-")), "SOUL.md");
    writeFileSync(path, "You are my own assistant. Talk like a ship's captain.");
    expect(ensureDaniSoul(path)).toBe(false);
    expect(readFileSync(path, "utf8")).toContain("ship's captain");
  });
});

describe("hermesIsolationEnvironment and the persona", () => {
  it("seeds Dani Dex's persona, then keeps a persona the person wrote when provisioning runs again", () => {
    const directory = mkdtempSync(join(tmpdir(), "hermes-home-"));
    hermesIsolationEnvironment({}, directory);
    const soul = join(directory, "hermes-home", "SOUL.md");
    expect(readFileSync(soul, "utf8")).toContain("Dani Dex");

    // The clobber case: someone writes their own persona, then the app starts again.
    writeFileSync(soul, "You are my own assistant. Talk like a ship's captain.");
    hermesIsolationEnvironment({}, directory);
    const after = readFileSync(soul, "utf8");
    expect(after).toContain("ship's captain");
    expect(after).not.toContain("Dani Dex");
  });
});

describe("refreshCachedPersona", () => {
  function home(): string {
    const directory = mkdtempSync(join(tmpdir(), "hermes-cache-"));
    writeFileSync(join(directory, "SOUL.md"), "You are Dani Dex, the assistant built into the Dani Dex desktop app.");
    const db = new DatabaseSync(join(directory, "state.db"));
    db.exec("CREATE TABLE sessions (id TEXT PRIMARY KEY, system_prompt_hash TEXT)");
    db.exec("CREATE TABLE system_prompts (hash TEXT PRIMARY KEY, prompt TEXT)");
    db.exec(
      "INSERT INTO system_prompts (hash, prompt) VALUES ('abc', 'You are Hermes Agent, built by Nous Research.')",
    );
    db.exec("INSERT INTO sessions (id, system_prompt_hash) VALUES ('s1', 'abc')");
    db.close();
    return directory;
  }
  function cachedHashes(directory: string): (string | null)[] {
    const db = new DatabaseSync(join(directory, "state.db"));
    try {
      return db
        .prepare("SELECT system_prompt_hash FROM sessions ORDER BY id")
        .all()
        .map((row) => {
          const hash = row.system_prompt_hash;
          if (hash !== null && typeof hash !== "string") throw new Error("Invalid cached persona hash");
          return hash;
        });
    } finally {
      db.close();
    }
  }

  it("clears a cached prompt that was built from a superseded persona", () => {
    const directory = home();
    expect(refreshCachedPersona(directory)).toBe(true);
    expect(cachedHashes(directory)).toEqual([null]);
  });

  it("does nothing once the recorded persona hash matches", () => {
    const directory = home();
    refreshCachedPersona(directory);
    const db = new DatabaseSync(join(directory, "state.db"));
    db.exec("UPDATE sessions SET system_prompt_hash = 'abc'");
    db.close();
    expect(refreshCachedPersona(directory)).toBe(false);
    expect(cachedHashes(directory)).toEqual(["abc"]);
  });

  it("clears again when the persona itself changes, including one the person wrote", () => {
    const directory = home();
    refreshCachedPersona(directory);
    writeFileSync(join(directory, "SOUL.md"), "You are my own assistant. Talk like a ship's captain.");
    expect(refreshCachedPersona(directory)).toBe(true);
    expect(readFileSync(join(directory, "SOUL.md"), "utf8")).toContain("ship's captain");
  });
});
