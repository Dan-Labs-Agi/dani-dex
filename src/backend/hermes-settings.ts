import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDynamicRecord } from "@openbot/contracts/runtime-values";
import { createOpenBotLogger } from "@openbot/logging";
import { isMap, parse as parseYaml, parseDocument, stringify as stringifyYaml } from "yaml";
import { homeSkillRoot } from "./home-skills";
import { syncSharedHermesAuth } from "./hermes-auth-sync";
import { ensureModelDefault } from "./hermes-model-default";
import { HERMES_SHARED_ROOT_ENV, hermesHome, hermesSharedRoot } from "./process-confinement";

const logger = createOpenBotLogger("provider-runtime");

export interface HermesAgentSettings {
  readonly coding_context?: "auto" | "focus" | "on" | "off";
  readonly disabled_toolsets?: readonly string[];
}

export interface HermesSkillSettings {
  readonly external_dirs?: readonly string[];
}

export const HERMES_AGENT_SETTINGS = {
  coding_context: "focus",
  disabled_toolsets: ["browser"],
} as const satisfies HermesAgentSettings;

export interface HermesEndpoint {
  readonly name: string;
  readonly baseUrl: string;
  readonly apiKey: string | null;
  /** The models this endpoint serves. Declared models are listed even when the endpoint cannot be probed. */
  readonly models?: readonly string[];
}

/** The v12 `providers:` dict plus the legacy `custom_providers:` list: Hermes reads each in a different place. */
export function hermesEndpointSettings(endpoints: readonly HermesEndpoint[]): Record<string, unknown> {
  if (endpoints.length === 0) return {};
  const providers = Object.fromEntries(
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
  );
  return {
    // A declared endpoint goes in one shape only: writing both makes Hermes list the same model twice, and the
    // second id carries a space, which the app rejects. An empty providers: map still counts as a shape and
    // hides the declared endpoints, so the key is left out entirely when nothing goes in it.
    ...(Object.keys(providers).length ? { providers } : {}),
    custom_providers: endpoints.map((endpoint) => ({
      name: endpoint.name,
      base_url: endpoint.baseUrl,
      api_mode: "chat_completions" as const,
      // A declared endpoint carries the app's own placeholder key when it has none: Hermes lists a custom
      // provider only when the entry has a key line, and neither the local proxy nor the pool reads it.
      ...(endpoint.apiKey
        ? { api_key: endpoint.apiKey }
        : endpoint.models?.length
          ? { api_key: "dani" }
          : {}),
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
  const list = Array.isArray(current)
    ? current
    : current !== null && typeof current === "object" && "toJSON" in current
      ? (current as { toJSON(): unknown }).toJSON()
      : [];
  const dirs = Array.isArray(list) ? list.filter((dir): dir is string => typeof dir === "string") : [];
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
  if (!directory || env.HERMES_HOME?.trim()) return {};
  const home = join(directory, "hermes-home");
  try {
    mkdirSync(home, { recursive: true, mode: 0o700 });
  } catch (error) {
    logger.warn("dani-dex could not create its own Hermes home.", { error: String(error) });
    return {};
  }
  ensureUserExternalSkillsDir(join(home, "config.yaml"), homeSkillRoot());
  ensureModelDefault(join(home, "config.yaml"));
  syncSharedHermesAuth(hermesSharedRoot(env), home);
  return { HERMES_HOME: home, [HERMES_SHARED_ROOT_ENV]: hermesSharedRoot(env) };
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
