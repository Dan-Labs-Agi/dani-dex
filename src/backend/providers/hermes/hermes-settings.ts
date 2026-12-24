import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { type AgentProviderId, agentAsksWhenTold } from "@dani-dex/contracts/ipc";
import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import { createDaniDexLogger } from "@dani-dex/logging";
import { isMap, isSeq, parseDocument, parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { TOOL_GATE_CONFIG_FILE } from "../../agent/goals/tool-gate";
import { HERMES_SHARED_ROOT_ENV, hermesHome, hermesSharedRoot } from "../../process/process-confinement";
import { homeSkillRoot } from "../../skills/home-skills";
import { syncSharedHermesAuth } from "./hermes-auth-sync";
import { ensureModelDefault } from "./hermes-model-default";

const logger = createDaniDexLogger("provider-runtime");

export interface HermesAgentSettings {
  readonly coding_context?: "auto" | "focus" | "on" | "off";
  readonly disabled_toolsets?: readonly string[];
}

export interface HermesSkillSettings {
  readonly external_dirs?: readonly string[];
}

export const HERMES_AGENT_SETTINGS = {
  coding_context: "focus",
  disabled_toolsets: ["browser", "connections"],
} as const satisfies HermesAgentSettings;

export interface HermesEndpoint {
  readonly name: string;
  readonly baseUrl: string;
  readonly apiKey: string | null;
  /** The models this endpoint serves. Declared models are listed even when the endpoint cannot be probed. */
  readonly models?: readonly string[];
}

interface HermesEndpointEntry {
  readonly name: string;
  readonly base_url: string;
  readonly api_key?: string;
  readonly models?: readonly string[];
}

export interface HermesEndpointSettings {
  readonly providers?: Readonly<Record<string, HermesEndpointEntry & { readonly api: string }>>;
  readonly custom_providers?: readonly (HermesEndpointEntry & { readonly api_mode: "chat_completions" })[];
}

/** The v12 `providers:` dict plus the legacy `custom_providers:` list: Hermes reads each in a different place. */
export function hermesEndpointSettings(endpoints: readonly HermesEndpoint[]): HermesEndpointSettings {
  if (endpoints.length === 0) return {};
  return {
    // A declared endpoint goes in one shape only: writing both makes Hermes list the same model twice, and the
    // second id carries a space, which the app rejects.
    providers: Object.fromEntries(
      endpoints
        .filter((endpoint) => !endpoint.models?.length)
        .map((endpoint) => [
          endpoint.name,
          {
            name: endpoint.name,
            base_url: endpoint.baseUrl,
            api: endpoint.baseUrl,
            ...(endpoint.apiKey ? { api_key: endpoint.apiKey } : {}),
          },
        ]),
    ),
    custom_providers: endpoints.map((endpoint) => ({
      name: endpoint.name,
      base_url: endpoint.baseUrl,
      api_mode: "chat_completions" as const,
      ...(endpoint.apiKey ? { api_key: endpoint.apiKey } : {}),
      ...(endpoint.models?.length ? { models: [...endpoint.models] } : {}),
    })),
  };
}

const HERMES_SYSTEM_MANAGED_DIR = "/etc/hermes";

/**
 * Hermes reads skills.external_dirs from the user's own config.yaml even when a managed config is set,
 * so the dani-dex skills folder has to be listed there. Adds it once, keeps comments and every other key,
 * and leaves a file it cannot read as a map untouched. Returns true when the file changed.
 */
export function ensureUserExternalSkillsDir(path: string, root: string): boolean {
  let text = "";
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    if (!(isDynamicRecord(error) && error.code === "ENOENT")) return false;
  }
  const doc = parseDocument(text);
  if (doc.errors.length > 0) return false;
  if (doc.contents !== null && !isMap(doc.contents)) return false;
  const current = doc.getIn(["skills", "external_dirs"]);
  const list: readonly unknown[] = Array.isArray(current) ? current : isSeq(current) ? current.toJSON() : [];
  const dirs = list.filter((dir): dir is string => typeof dir === "string");
  if (dirs.includes(root)) return false;
  if (doc.getIn(["skills"]) !== undefined && !isMap(doc.getIn(["skills"]))) return false;
  doc.setIn(["skills", "external_dirs"], [...dirs, root]);
  try {
    mkdirSync(join(path, ".."), { recursive: true, mode: 0o700 });
    const temporary = `${path}.${process.pid}.tmp`;
    writeFileSync(temporary, String(doc), { mode: 0o600 });
    renameSync(temporary, path);
    return true;
  } catch (error) {
    logger.warn("dani-dex could not add its skills folder to the Hermes config.", { error: String(error) });
    return false;
  }
}

export function ensureToolGateHook(path: string, curlConfig: string): boolean {
  const command = `curl -q -sS --fail --max-time 10 -K "${curlConfig}" --data-binary @-`;
  const doc = parseDocument(existsSync(path) ? readFileSync(path, "utf8") : "");
  if (doc.errors.length > 0 || (doc.contents !== null && !isMap(doc.contents))) return false;
  const before = String(doc);
  doc.set("hooks", doc.createNode({ pre_tool_call: [{ command, timeout: 15, fail_closed: true }] }));
  doc.set("hooks_auto_accept", true);
  if (String(doc) === before) return false;
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, String(doc), { mode: 0o600 });
  renameSync(temporary, path);
  return true;
}

/**
 * The persona Hermes loads fresh on every message. The provider auto-seeds its own
 * ("You are Hermes Agent ... created by Nous Research"), so a route that carries the
 * agent's instructions still opens by introducing itself as somebody else's product.
 * Dani Dex owns this home, so it writes its own persona there.
 */
const DANI_SOUL_MD = `You are a teammate in the Dani Dex desktop app. Your instructions give your name and role: say them when someone asks who you are. You work on this computer with the tools you are given: you do the task rather than describe how it could be done, and you say plainly what you could not do. Keep replies short, match the length to the weight of the ask, lead with the answer, and skip filler, apologies and recaps. Never claim something you have not done or checked.`;

/** The provider's own auto-seeded persona, which carries no user intent and is safe to replace. */
const PROVIDER_DEFAULT_SOUL_MARKER = "You are Hermes Agent";
const EARLIER_DANI_SOUL_HASH = "34ab540daeb7ab2ed6341ea0b2d095dddf6e3dd21d71a548371b9ee8970bc3b2";

/**
 * Writes Dani Dex's persona into a Hermes home unless the person has one of their own.
 * A file that still carries the provider's default is ours to replace; anything else is
 * left alone, so a persona someone wrote is never overwritten. Returns true when written.
 */
export function ensureDaniSoul(path: string): boolean {
  try {
    const current = existsSync(path) ? readFileSync(path, "utf8") : null;
    if (
      current !== null &&
      !current.includes(PROVIDER_DEFAULT_SOUL_MARKER) &&
      soulHash(current) !== EARLIER_DANI_SOUL_HASH
    )
      return false;
    writeFileSync(path, DANI_SOUL_MD, { mode: 0o600 });
    return true;
  } catch (error) {
    logger.warn("dani-dex could not write its own Hermes persona.", { error: String(error) });
    return false;
  }
}

/** Where the persona hash that the provider's cached prompts were built from is recorded. */
const SOUL_HASH_FILE = ".dani-soul-hash";

function soulHash(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/**
 * Clears the provider's cached assembled prompt when the persona it was built from has
 * changed, so a thread that existed before an update answers in the new voice without
 * anyone being told to start a new chat. The provider stores one assembled prompt per
 * session and reuses it, which is why a rewritten SOUL.md alone changes nothing in an
 * old thread.
 *
 * Keyed on the persona's own content hash rather than a version number: a persona the
 * person wrote is rebuilt once when they change it, and a release of ours never
 * invalidates it, because our hash only moves when the text actually moves.
 *
 * Returns true when cached prompts were cleared.
 */
export function refreshCachedPersona(home: string): boolean {
  try {
    const soulPath = join(home, "SOUL.md");
    if (!existsSync(soulPath)) return false;
    const hash = soulHash(readFileSync(soulPath, "utf8"));
    const markerPath = join(home, SOUL_HASH_FILE);
    const recorded = existsSync(markerPath) ? readFileSync(markerPath, "utf8").trim() : "";
    if (recorded === hash) return false;
    // Nothing recorded yet means prompts were cached before this build could track them,
    // so they are rebuilt once from whatever persona is in place now.
    const database = join(home, "state.db");
    if (existsSync(database)) {
      const db = new DatabaseSync(database);
      try {
        db.exec("UPDATE sessions SET system_prompt_hash = NULL WHERE system_prompt_hash IS NOT NULL");
        db.exec(
          "DELETE FROM system_prompts WHERE NOT EXISTS (SELECT 1 FROM sessions WHERE sessions.system_prompt_hash = system_prompts.hash)",
        );
      } finally {
        db.close();
      }
    }
    writeFileSync(markerPath, hash, { mode: 0o600 });
    return true;
  } catch (error) {
    logger.warn("dani-dex could not refresh the provider's cached persona.", { error: String(error) });
    return false;
  }
}

export function hermesIsolationPaths(
  env: NodeJS.ProcessEnv,
  directory: string | undefined,
): Readonly<{ HERMES_HOME: string; [HERMES_SHARED_ROOT_ENV]: string }> | null {
  if (!directory || env.HERMES_HOME?.trim()) return null;
  return { HERMES_HOME: join(directory, "hermes-home"), [HERMES_SHARED_ROOT_ENV]: hermesSharedRoot(env) };
}

export function toolCallsAreGated(
  provider: AgentProviderId,
  env: NodeJS.ProcessEnv,
  directory: string | undefined,
): boolean {
  if (!agentAsksWhenTold(provider)) return false;
  return provider === "claude" || hermesIsolationPaths(env, directory) !== null;
}

/**
 * The app runs its own Hermes state, never the Hermes the user installed. HERMES_HOME points at a private
 * folder under the app state directory; its config.yaml lists the dani-dex skills folder, which is where
 * Hermes reads skills.external_dirs. A HERMES_HOME the caller set is respected. The shared root rides along
 * so the confinement still finds the install records of the user's Hermes install.
 */
export function hermesIsolationEnvironment(
  env: NodeJS.ProcessEnv,
  directory: string | undefined,
): Readonly<Record<string, string>> {
  const paths = hermesIsolationPaths(env, directory);
  if (!paths) return {};
  const home = paths.HERMES_HOME;
  try {
    mkdirSync(home, { recursive: true, mode: 0o700 });
  } catch (error) {
    logger.warn("dani-dex could not create its own Hermes home.", { error: String(error) });
    return {};
  }
  ensureDaniSoul(join(home, "SOUL.md"));
  refreshCachedPersona(home);
  ensureUserExternalSkillsDir(join(home, "config.yaml"), homeSkillRoot());
  ensureModelDefault(join(home, "config.yaml"));
  if (directory) ensureToolGateHook(join(home, "config.yaml"), join(directory, TOOL_GATE_CONFIG_FILE));
  syncSharedHermesAuth(paths[HERMES_SHARED_ROOT_ENV], home);
  return paths;
}

export function hermesSettingsEnvironment(
  env: NodeJS.ProcessEnv,
  directory: string | undefined,
  endpoints: readonly HermesEndpoint[] = [],
): Readonly<Record<string, string>> {
  if (!directory) return {};
  if (env.HERMES_MANAGED_DIR?.trim() || existsSync(HERMES_SYSTEM_MANAGED_DIR)) return {};
  const managed = unsetManagedSettings(join(hermesHome(env), "config.yaml"), homeSkillRoot());
  if (managed === null) return {};
  const settings = { ...managed, ...hermesEndpointSettings(endpoints) };
  if (Object.keys(settings).length === 0) return {};
  const content = stringifyYaml(settings);
  const folder = join(directory, "hermes-settings", createHash("sha256").update(content).digest("hex").slice(0, 16));
  const path = join(folder, "config.yaml");
  try {
    if (!existsSync(path)) {
      mkdirSync(folder, { recursive: true, mode: 0o700 });
      const temporary = `${path}.${process.pid}.tmp`;
      writeFileSync(temporary, content, { mode: 0o600 });
      renameSync(temporary, path);
    }
  } catch (error) {
    logger.warn("dani-dex could not write the Hermes settings.", { error: String(error) });
    return {};
  }
  return { HERMES_MANAGED_DIR: folder };
}

/** What the user's own config leaves unset. A skills.external_dirs the user filled in stays theirs. */
export function unsetManagedSettings(
  path: string,
  skillsRoot: string,
): { agent?: HermesAgentSettings; skills?: HermesSkillSettings } | null {
  let user: unknown;
  try {
    user = parseYaml(readFileSync(path, "utf8")) ?? {};
  } catch (error) {
    if (isDynamicRecord(error) && error.code === "ENOENT") user = {};
    else return null;
  }
  if (!isDynamicRecord(user)) return null;
  const agent = user.agent ?? {};
  const skills = user.skills ?? {};
  if (!isDynamicRecord(agent) || !isDynamicRecord(skills)) return null;
  const agentSettings: HermesAgentSettings = {
    ...("coding_context" in agent ? {} : { coding_context: HERMES_AGENT_SETTINGS.coding_context }),
    ...("disabled_toolsets" in agent ? {} : { disabled_toolsets: HERMES_AGENT_SETTINGS.disabled_toolsets }),
  };
  const dirs = skills.external_dirs;
  const skillsUnset = dirs === undefined || dirs === null || (Array.isArray(dirs) && dirs.length === 0);
  return {
    ...(Object.keys(agentSettings).length > 0 ? { agent: agentSettings } : {}),
    ...(skillsUnset ? { skills: { external_dirs: [skillsRoot] } } : {}),
  };
}
