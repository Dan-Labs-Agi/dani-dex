import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * The count that decides whether a training run is worth starting, over a dump folder of trace records.
 * Reads both kinds: agent runs (one jsonl per session) and human recordings (one json per recording).
 * Usage: bun scripts/trace-count.ts <folder>
 */

interface Step {
  instruction?: string;
  agent_id?: string | null;
  produced_by?: string | null;
  app?: string;
  app_name?: string;
  verified?: boolean;
  outcome?: string;
  step_outcome?: string;
  retryOf?: number;
  retry_of_step_index?: number;
  elements?: { role?: string }[];
  verification?: { verified?: boolean };
  snapshot?: { app?: string; elements?: { role?: string }[] };
}

const verifiedOf = (step: Step): boolean => step.verification?.verified ?? step.verified ?? false;
const outcomeOf = (step: Step): string => step.outcome ?? step.step_outcome ?? (verifiedOf(step) ? "success" : "failed");
const appOf = (step: Step): string | undefined => step.app ?? step.app_name ?? step.snapshot?.app;
const rolesOf = (step: Step): string[] =>
  (step.snapshot?.elements ?? step.elements ?? []).map((element) => element.role ?? "").filter((role) => role !== "");

function percentile(values: number[], fraction: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1));
  return sorted[index] ?? 0;
}

export function countDump(sessions: { instruction?: string; steps: Step[] }[]) {
  const perSession = sessions.map((session) => session.steps.length);
  const steps = sessions.flatMap((session) => session.steps);
  const verified = steps.filter(verifiedOf);
  const roles = new Set(steps.flatMap(rolesOf));
  const apps = new Set(steps.map(appOf).filter((app): app is string => app !== undefined && app !== ""));
  const agents = new Set(steps.map((step) => step.agent_id).filter((id): id is string => typeof id === "string" && id !== ""));
  const producers = new Set(steps.map((step) => step.produced_by).filter((name): name is string => typeof name === "string" && name !== ""));
  const byInstruction = new Map<string, number>();
  for (const session of sessions) {
    const instruction = session.instruction ?? session.steps[0]?.instruction ?? "(none)";
    byInstruction.set(instruction, (byInstruction.get(instruction) ?? 0) + session.steps.filter(verifiedOf).length);
  }
  return {
    sessions: sessions.length,
    steps: steps.length,
    verified_steps: verified.length,
    failed_steps: steps.filter((step) => outcomeOf(step) === "failed").length,
    retried_steps: steps.filter((step) => outcomeOf(step) === "retried" || step.retryOf !== undefined || step.retry_of_step_index !== undefined).length,
    median_steps_per_session: percentile(perSession, 0.5),
    p90_steps_per_session: percentile(perSession, 0.9),
    distinct_apps: apps.size,
    distinct_agents: agents.size,
    /** Empty when the records name no model, which is honest rather than a guess. */
    producers: [...producers].sort(),
    distinct_roles: roles.size,
    verified_steps_per_instruction: Object.fromEntries([...byInstruction.entries()].sort((a, b) => b[1] - a[1])),
  };
}

async function readSessions(folder: string): Promise<{ instruction?: string; steps: Step[] }[]> {
  const names = await readdir(folder).catch(() => [] as string[]);
  const sessions: { instruction?: string; steps: Step[] }[] = [];
  for (const name of names) {
    const path = join(folder, name);
    if (name.endsWith(".jsonl")) {
      const lines = (await readFile(path, "utf8")).split("\n").filter((line) => line.trim() !== "");
      const steps = lines.map((line) => JSON.parse(line) as Step);
      const instruction = steps.find((step) => step.instruction)?.instruction;
      sessions.push({ ...(instruction ? { instruction } : {}), steps });
    } else if (name.endsWith(".json")) {
      const trace = JSON.parse(await readFile(path, "utf8")) as { instruction?: string; name?: string; steps?: Step[] };
      sessions.push({ instruction: trace.instruction ?? trace.name, steps: trace.steps ?? [] });
    }
  }
  return sessions;
}

if (import.meta.main) {
  const folder = process.argv[2];
  if (!folder) {
    console.error("usage: bun scripts/trace-count.ts <folder>");
    process.exit(2);
  }
  const sessions = await readSessions(folder);
  console.log(JSON.stringify(countDump(sessions), null, 2));
}
