/**
 * What an interrupted Dani install remembers, so the next attempt does not start from nothing.
 *
 * The install runs the upstream script in stages, and each stage writes real files. A failure in the last stage
 * used to throw all of that away: the next attempt began at the first stage and the progress bar began at zero,
 * which on a small machine is how a person ends up watching the same 40% twice. This module is the bookkeeping
 * only: which stages finished, how far the bar really is, and how many attempts a stage is worth.
 */

export const HERMES_INSTALL_STAGES = [
  ["prerequisites", 2],
  ["repository", 15],
  ["venv", 8],
  ["python-deps", 40],
  ["config", 2],
  ["products", 30],
  ["complete", 3],
] as const;

export type HermesInstallStage = (typeof HERMES_INSTALL_STAGES)[number][0];

export interface HermesInstallRecord {
  commit: string;
  completed: HermesInstallStage[];
}

const EMPTY: HermesInstallRecord = { commit: "", completed: [] };

const STAGE_NAMES = new Set<string>(HERMES_INSTALL_STAGES.map(([stage]) => stage));

/** A parsed record before any of its fields are trusted: an object, or nothing worth reading. */
function isStoredRecord(value: unknown): value is { commit?: unknown; completed?: unknown } {
  return typeof value === "object" && value !== null;
}

function isInstallStage(value: unknown): value is HermesInstallStage {
  return typeof value === "string" && STAGE_NAMES.has(value);
}

/**
 * The record a previous attempt left. Unreadable text, an unknown stage, or a record for another pinned commit
 * all mean start over: a half-finished install of a different harness must never be resumed.
 */
export function readInstallRecord(text: string | null, commit: string): HermesInstallRecord {
  if (text === null) return { ...EMPTY, commit };
  try {
    const parsed = JSON.parse(text);
    if (!isStoredRecord(parsed)) return { ...EMPTY, commit };
    const { commit: storedCommit, completed } = parsed;
    if (storedCommit !== commit || !Array.isArray(completed)) return { ...EMPTY, commit };
    return { commit, completed: completed.filter(isInstallStage) };
  } catch {
    return { ...EMPTY, commit };
  }
}

export function withStageCompleted(record: HermesInstallRecord, stage: HermesInstallStage): HermesInstallRecord {
  if (record.completed.includes(stage)) return record;
  return { commit: record.commit, completed: [...record.completed, stage] };
}

/**
 * The stages still to run, in order, and the progress the bar should already show. Progress is the sum of the
 * completed stages' own shares, so a resumed install that finished python-deps shows 67 and not 2.
 */
export function resumePlan(record: HermesInstallRecord): {
  done: HermesInstallStage[];
  todo: { stage: HermesInstallStage; share: number }[];
  progress: number;
} {
  const done = HERMES_INSTALL_STAGES.filter(([stage]) => record.completed.includes(stage)).map(([stage]) => stage);
  const todo = HERMES_INSTALL_STAGES.filter(([stage]) => !record.completed.includes(stage)).map(([stage, share]) => ({
    stage,
    share,
  }));
  const progress = HERMES_INSTALL_STAGES.filter(([stage]) => record.completed.includes(stage)).reduce(
    (total, [, share]) => total + share,
    0,
  );
  return { done, todo, progress };
}

/**
 * How many attempts a stage gets, and how long to wait before each retry.
 *
 * A missing git or curl does not fix itself inside one install, and the config and complete stages are bookkeeping
 * that fails the same way twice, so those are tried once. The stages that reach the network or build wheels are
 * tried three times with a growing wait, because that is the class of failure that succeeds on a second attempt.
 */
export function stageAttempts(stage: HermesInstallStage): { attempts: number; delaysMs: number[] } {
  switch (stage) {
    case "prerequisites":
    case "config":
    case "complete":
      return { attempts: 1, delaysMs: [] };
    default:
      return { attempts: 3, delaysMs: [2_000, 10_000] };
  }
}

/** How a stage reads inside a sentence a person sees, rather than in the installer's own vocabulary. */
const STAGE_LABELS: Readonly<Record<HermesInstallStage, string>> = {
  prerequisites: "checking what your machine already has",
  repository: "downloading the Dani source",
  venv: "creating its Python environment",
  "python-deps": "installing its Python dependencies",
  config: "writing its settings",
  products: "building its screens",
  complete: "finishing",
};

export function stageLabel(stage: HermesInstallStage): string {
  return STAGE_LABELS[stage];
}
