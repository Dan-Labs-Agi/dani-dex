import type { InstalledSkill } from "@dani-dex/contracts/ipc";
import { Effect } from "effect";
import {
  buildRouterIndex,
  type RouterDecision,
  type RouterIndex,
  type RouterOptions,
  type RouterSkill,
  routeSkill,
} from "./skill-router";

/** The skills an agent can use now, as the router scores them. */
export function routerSkillsOf(installed: readonly InstalledSkill[]): RouterSkill[] {
  return installed.flatMap((skill): RouterSkill[] =>
    skill.problem || skill.enabled === false || skill.manualOnly || !skill.description
      ? []
      : [
          {
            id: skill.skillId,
            slug: skill.slug,
            name: skill.name,
            description: skill.description,
            source: "installed",
            ...(skill.location ? { location: skill.location } : {}),
          },
        ],
  );
}

export interface SkillRouterSettings {
  enabled(): boolean;
  options(agentId: string): RouterOptions;
}

const ALWAYS_ON: SkillRouterSettings = { enabled: () => true, options: () => ({}) };

/** Scores each prompt against the skills the agent has installed. Keeps one index per agent until its skills change. */
export class SkillRouter {
  readonly #indexes = new Map<string, { signature: string; index: RouterIndex }>();

  constructor(
    private readonly skills: (agentId: string) => Effect.Effect<readonly RouterSkill[], unknown>,
    private readonly settings: SkillRouterSettings = ALWAYS_ON,
  ) {}

  route(agentId: string, prompt: string): Effect.Effect<RouterDecision | null> {
    return Effect.gen({ self: this }, function* (): Effect.fn.Return<RouterDecision | null, unknown> {
      if (!this.settings.enabled()) return null;
      const skills = yield* this.skills(agentId);
      const signature = skills.map((skill) => `${skill.id}\u0000${skill.description.length}`).join("\u0001");
      let entry = this.#indexes.get(agentId);
      if (!entry || entry.signature !== signature) {
        entry = { signature, index: buildRouterIndex(skills) };
        this.#indexes.set(agentId, entry);
      }
      const installed = new Set(skills.map((skill) => skill.id));
      return routeSkill(entry.index, prompt, { ...this.settings.options(agentId), installed });
    }).pipe(Effect.catch(() => Effect.succeed(null)));
  }
}
