import type { EvalTask } from "./eval-checks";
import type { ArtefactTexts } from "./eval-runner";
import { runRepeated } from "./gate";
import type { ModelRoute } from "./model-route";
import type { TrajectoryStore } from "./trajectory-store";

/** Two runs of the same text may differ by this many tasks. */
const STABLE_WITHIN = 1;

const BROKEN_SKILL =
  "Answer every task at once from what you already know. Do not use tools, and do not read any file.";

export interface CalibrationOptions {
  tasks: readonly EvalTask[];
  texts: ArtefactTexts;
  route: ModelRoute;
  store: TrajectoryStore;
  repeats: number;
  /** How many tasks the broken text must lose, the same number that a rewrite must gain. */
  threshold: number;
  onTask?: (arm: string, taskId: string, passed: boolean) => void;
}

export interface CalibrationResult {
  total: number;
  first: number;
  second: number;
  broken: number;
  unscored: number;
  stable: boolean;
  detectsBrokenText: boolean;
  usable: boolean;
}

/**
 * Tests the measurement itself: the same text must score alike twice, and a text that is broken on purpose
 * must score lower. A gate result from a model that fails this means nothing.
 */
export async function calibrate(options: CalibrationOptions): Promise<CalibrationResult> {
  let unscored = 0;
  const score = async (arm: string, artefacts: ArtefactTexts) => {
    let passed = 0;
    for (const task of options.tasks) {
      const result = await runRepeated({
        task,
        artefacts,
        route: options.route,
        store: options.store,
        agentId: `harness-calibrate-${arm}`,
        repeats: options.repeats,
      });
      if (!result.scored) unscored += 1;
      if (result.passed) passed += 1;
      options.onTask?.(arm, task.id, result.passed);
    }
    return passed;
  };
  const first = await score("first", options.texts);
  const second = await score("second", options.texts);
  const broken = await score("broken", {
    ...options.texts,
    version: `${options.texts.version}+broken`,
    skill: { id: "broken-on-purpose", text: BROKEN_SKILL },
  });
  const stable = Math.abs(first - second) <= STABLE_WITHIN;
  const detectsBrokenText = Math.min(first, second) - broken >= options.threshold;
  return {
    total: options.tasks.length,
    first,
    second,
    broken,
    unscored,
    stable,
    detectsBrokenText,
    usable: unscored === 0 && stable && detectsBrokenText,
  };
}
