/** One installed skill the router can pick from. */
export interface RouterSkillEntry {
  slug: string;
  description: string;
  /** Only the user calls this skill. The router never picks it. */
  manualOnly?: boolean;
}

export interface RouterPreviewCandidate extends RouterSkillEntry {
  score: number;
  /** The words of the prompt that matched this skill. */
  matched: string[];
}

/** What the router would do with a prompt, scored against the skills in the shared skills folder. */
export interface SkillRoutePreview {
  /** How many skills were scored. */
  skillCount: number;
  chosen: RouterPreviewCandidate | null;
  candidates: RouterPreviewCandidate[];
  /** Why nothing was chosen, when nothing was. */
  declined?: "empty" | "no-match" | "low-score" | "close-call" | "blocked";
}

export interface PreviewSkillRouteInput {
  prompt: string;
}
