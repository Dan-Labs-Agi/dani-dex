const LEGACY_PREFIX = "OPENBOT_";
const PREFIX = "DANI_DEX_";
const SHARED_WITH_CHILD_PROCESSES: ReadonlySet<string> = new Set(["OPENBOT_AGENT_PROCESS", "OPENBOT_REMOTE_SETUP"]);

export function adoptLegacyEnvironment(environment: NodeJS.ProcessEnv): void {
  for (const [name, value] of Object.entries(environment)) {
    if (!name.startsWith(LEGACY_PREFIX) || SHARED_WITH_CHILD_PROCESSES.has(name)) continue;
    delete environment[name];
    environment[`${PREFIX}${name.slice(LEGACY_PREFIX.length)}`] ??= value;
  }
}
