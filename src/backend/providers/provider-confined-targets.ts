import { mkdirSync } from "node:fs";
import {
  clineStatePaths,
  confineSpawnTarget,
  hermesHome,
  hermesStatePaths,
  type ProcessConfinement,
  type ProviderStatePaths,
  type SpawnTarget,
} from "../process/process-confinement";

export function confineClineTarget(target: SpawnTarget, confinement: ProcessConfinement): SpawnTarget {
  const state = clineStatePaths();
  for (const folder of state.writable) mkdirSync(folder, { recursive: true, mode: 0o700 });
  return confineSpawnTarget(target, confinement, state);
}

export function confineHermesTarget(
  target: SpawnTarget,
  confinement: ProcessConfinement,
  env: NodeJS.ProcessEnv,
): SpawnTarget {
  mkdirSync(hermesHome(env), { recursive: true, mode: 0o700 });
  return confineSpawnTarget(target, confinement, hermesStatePaths(env));
}

export function confineWithState(
  target: SpawnTarget,
  confinement: ProcessConfinement,
  statePaths: (env: NodeJS.ProcessEnv) => ProviderStatePaths,
  agentEnvironment: Readonly<Record<string, string>> | undefined,
): SpawnTarget {
  const state = statePaths({ ...process.env, ...agentEnvironment });
  for (const folder of state.writable) mkdirSync(folder, { recursive: true, mode: 0o700 });
  return confineSpawnTarget(target, confinement, state);
}
