import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { isDynamicRecord } from "@openbot/contracts/runtime-values";
import { createOpenBotLogger } from "@openbot/logging";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { hermesHome } from "./process-confinement";

const logger = createOpenBotLogger("provider-runtime");

export interface HermesAgentSettings {
  readonly coding_context?: "auto" | "focus" | "on" | "off";
  readonly disabled_toolsets?: readonly string[];
}

export const HERMES_AGENT_SETTINGS = {
  coding_context: "focus",
  disabled_toolsets: ["browser"],
} as const satisfies HermesAgentSettings;

export interface HermesCustomProvider {
  readonly name: string;
  readonly baseUrl: string;
  readonly apiKey: string | null;
}

const HERMES_SYSTEM_MANAGED_DIR = "/etc/hermes";

interface UserHermesConfig {
  readonly hasCodingContext: boolean;
  readonly hasDisabledToolsets: boolean;
  readonly hasCustomProviders: boolean;
}

function hermesIsManagedElsewhere(env: NodeJS.ProcessEnv): boolean {
  return Boolean(env.HERMES_MANAGED_DIR?.trim()) || existsSync(HERMES_SYSTEM_MANAGED_DIR);
}

function unsetAgentSettings(user: UserHermesConfig): HermesAgentSettings {
  return {
    ...(user.hasCodingContext ? {} : { coding_context: HERMES_AGENT_SETTINGS.coding_context }),
    ...(user.hasDisabledToolsets ? {} : { disabled_toolsets: HERMES_AGENT_SETTINGS.disabled_toolsets }),
  };
}

export function hermesSettingsEnvironment(
  env: NodeJS.ProcessEnv,
  directory: string | undefined,
  customProviders: readonly HermesCustomProvider[] = [],
): Readonly<Record<string, string>> {
  if (!directory) return {};
  if (hermesIsManagedElsewhere(env)) return {};
  const user = readUserHermesConfig(env);
  if (user === null) return {};
  const agent = unsetAgentSettings(user);
  if (customProviders.length > 0 && user.hasCustomProviders)
    logger.warn("dani-dex did not give Hermes its custom providers, because the Hermes config.yaml has its own.");
  const providers = user.hasCustomProviders ? [] : customProviders.map(customProviderEntry);
  if (Object.keys(agent).length === 0 && providers.length === 0) return {};
  const content = stringifyYaml({
    ...(Object.keys(agent).length > 0 ? { agent } : {}),
    ...(providers.length > 0 ? { custom_providers: providers } : {}),
  });
  const folder = writeManagedHermesConfig(join(directory, "hermes-settings"), content);
  return folder === null ? {} : { HERMES_MANAGED_DIR: folder };
}

const UNUSED_MANAGED_CONFIG_MS = 7 * 24 * 60 * 60_000;

function writeManagedHermesConfig(root: string, content: string): string | null {
  const name = createHash("sha256").update(content).digest("hex").slice(0, 16);
  const folder = join(root, name);
  const path = join(folder, "config.yaml");
  try {
    if (existsSync(path)) {
      const now = new Date();
      utimesSync(folder, now, now);
    } else {
      mkdirSync(folder, { recursive: true, mode: 0o700 });
      const temporary = `${path}.${process.pid}.tmp`;
      writeFileSync(temporary, content, { mode: 0o600 });
      renameSync(temporary, path);
    }
  } catch (error) {
    logger.warn("dani-dex could not write a Hermes config.", { error: String(error) });
    return null;
  }
  removeUnusedManagedConfigs(root, name);
  return folder;
}

function removeUnusedManagedConfigs(root: string, current: string): void {
  try {
    const oldest = Date.now() - UNUSED_MANAGED_CONFIG_MS;
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === current) continue;
      const folder = join(root, entry.name);
      if (statSync(folder).mtimeMs < oldest) rmSync(folder, { recursive: true, force: true });
    }
  } catch (error) {
    logger.warn("dani-dex could not remove an unused Hermes config.", { error: String(error) });
  }
}

function customProviderEntry(provider: HermesCustomProvider) {
  return {
    name: provider.name,
    base_url: provider.baseUrl,
    api_mode: "chat_completions" as const,
    ...(provider.apiKey ? { api_key: provider.apiKey } : {}),
  };
}

function readUserHermesConfig(env: NodeJS.ProcessEnv): UserHermesConfig | null {
  let user: unknown;
  try {
    user = parseYaml(readFileSync(join(hermesHome(env), "config.yaml"), "utf8")) ?? {};
  } catch (error) {
    if (isDynamicRecord(error) && error.code === "ENOENT") user = {};
    else return null;
  }
  if (!isDynamicRecord(user)) return null;
  const agent = user.agent ?? {};
  if (!isDynamicRecord(agent)) return null;
  return {
    hasCodingContext: "coding_context" in agent,
    hasDisabledToolsets: "disabled_toolsets" in agent,
    hasCustomProviders: "custom_providers" in user,
  };
}
