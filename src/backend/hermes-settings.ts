import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDynamicRecord } from "@openbot/contracts/runtime-values";
import { createOpenBotLogger } from "@openbot/logging";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { homeSkillRoot } from "./home-skills";
import { hermesHome } from "./process-confinement";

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

const HERMES_SYSTEM_MANAGED_DIR = "/etc/hermes";

export function hermesSettingsEnvironment(
  env: NodeJS.ProcessEnv,
  directory: string | undefined,
): Readonly<Record<string, string>> {
  if (!directory) return {};
  if (env.HERMES_MANAGED_DIR?.trim() || existsSync(HERMES_SYSTEM_MANAGED_DIR)) return {};
  const managed = unsetManagedSettings(join(hermesHome(env), "config.yaml"), homeSkillRoot());
  if (managed === null || Object.keys(managed).length === 0) return {};
  const content = stringifyYaml(managed);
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
