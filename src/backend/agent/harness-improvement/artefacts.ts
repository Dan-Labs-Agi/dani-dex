import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import { unifiedDiff } from "./diff";
import type { ArtefactTexts } from "./eval-runner";
import type { RewriteTargetKind } from "./types";

interface ArtefactVersion {
  version: number;
  text: string;
  at: string;
  /** The proposal that produced this version, or null for the starting text. */
  proposalId: string | null;
  reason: string;
  /** Set on a rollback: the version whose text is in use again. */
  restores?: number;
}

export interface StoredArtefact {
  id: string;
  kind: RewriteTargetKind;
  versions: ArtefactVersion[];
}

/**
 * The artefacts a rewrite may change, with every version kept.
 *
 * Safety and approval text is refused here as well as in the rewriter: the
 * store is the last gate, so a bug in the proposal path cannot ship a change to
 * approval logic.
 */
const PROTECTED = /(^|[:.])(safety|approval|approvals|permission|permissions|guard|guards|policy)([:.]|$)/i;

export function isProtectedArtefact(id: string): boolean {
  return PROTECTED.test(id);
}

export class ArtefactStore {
  readonly #file: string;
  #artefacts: Record<string, StoredArtefact>;

  constructor(root: string, seed: Record<string, { kind: RewriteTargetKind; text: string }>) {
    mkdirSync(root, { recursive: true });
    this.#file = join(root, "artefacts.json");
    this.#artefacts = this.#load(seed);
  }

  list(): StoredArtefact[] {
    return Object.values(this.#artefacts);
  }

  get(id: string): StoredArtefact | null {
    return this.#artefacts[id] ?? null;
  }

  current(id: string): string {
    const artefact = this.#artefacts[id];
    if (!artefact) throw new Error(`unknown artefact ${id}`);
    return artefact.versions[artefact.versions.length - 1]?.text ?? "";
  }

  version(id: string): number {
    return this.#artefacts[id]?.versions.length ?? 0;
  }

  /** Applies a new version, refusing protected artefacts and no-op edits. */
  apply(id: string, text: string, proposalId: string, reason: string): { version: number; diff: string } {
    if (isProtectedArtefact(id)) throw new Error(`refusing to rewrite protected artefact ${id}`);
    const artefact = this.#artefacts[id];
    if (!artefact) throw new Error(`unknown artefact ${id}`);
    const before = this.current(id);
    if (before.trim() === text.trim()) throw new Error("the proposed text is identical to the current text");
    const diff = unifiedDiff(before, text);
    artefact.versions.push({
      version: artefact.versions.length + 1,
      text,
      at: new Date().toISOString(),
      proposalId,
      reason,
    });
    this.#save();
    return { version: artefact.versions.length, diff };
  }

  /** The versions that the current text was built from, newest first. A rolled-back version is not one of them. */
  lineage(id: string): ArtefactVersion[] {
    const versions = this.#artefacts[id]?.versions ?? [];
    const line: ArtefactVersion[] = [];
    for (let index = versions.length - 1; index >= 0; ) {
      const version = versions[index];
      if (version === undefined) break;
      if (version.restores !== undefined) {
        index = version.restores - 1;
        continue;
      }
      line.push(version);
      index -= 1;
    }
    return line;
  }

  /** Puts the text before the current one back in use, as a new version, so the history stays complete. */
  rollback(id: string): { version: number; restored: string } {
    const artefact = this.#artefacts[id];
    if (!artefact) throw new Error(`unknown artefact ${id}`);
    const [current, earlier] = this.lineage(id);
    if (!current || !earlier) throw new Error(`${id} has no earlier version to restore`);
    artefact.versions.push({
      version: artefact.versions.length + 1,
      text: earlier.text,
      at: new Date().toISOString(),
      proposalId: earlier.proposalId,
      reason: `rollback of version ${current.version}`,
      restores: earlier.version,
    });
    this.#save();
    return { version: artefact.versions.length, restored: this.current(id) };
  }

  /** The texts the runner needs, composed from every current version. */
  texts(): ArtefactTexts {
    const prompt = this.current("system_prompt");
    const skillId = "task-craft";
    const skill = this.get(`skill:${skillId}`);
    const hints: Record<string, string> = {};
    for (const artefact of this.list()) {
      if (artefact.kind === "tool_hint") hints[artefact.id.replace(/^tool_hint:/, "")] = this.current(artefact.id);
    }
    const parts = [`prompt@${this.version("system_prompt")}`];
    if (skill) parts.push(`skill@${this.version(skill.id)}`);
    for (const tool of Object.keys(hints).sort()) {
      const version = this.version(`tool_hint:${tool}`);
      if (version > 1) parts.push(`${tool}@${version}`);
    }
    return {
      version: parts.join("+"),
      systemPrompt: prompt,
      skill: skill ? { id: skillId, text: this.current(skill.id) } : null,
      toolHints: hints,
    };
  }

  #load(seed: Record<string, { kind: RewriteTargetKind; text: string }>): Record<string, StoredArtefact> {
    if (existsSync(this.#file)) {
      return { ...seeded(seed), ...readArtefacts(this.#file) };
    }
    const fresh = seeded(seed);
    this.#artefacts = fresh;
    this.#save();
    return fresh;
  }

  #save(): void {
    const next = `${this.#file}.tmp`;
    writeFileSync(next, `${JSON.stringify(this.#artefacts, null, 2)}\n`, "utf8");
    renameSync(next, this.#file);
  }
}

/** Stops on a file it cannot read: starting again from the seed would drop every adopted text. */
function readArtefacts(file: string): Record<string, StoredArtefact> {
  let saved: Record<string, StoredArtefact> | null = null;
  try {
    saved = JSON.parse(readFileSync(file, "utf8"));
  } catch (cause) {
    throw new Error(`${file} is not valid JSON. Repair it or move it away, then try again.`, { cause });
  }
  const valid =
    isDynamicRecord(saved) &&
    Object.values(saved).every(
      (artefact) => isDynamicRecord(artefact) && Array.isArray(artefact.versions) && artefact.versions.length > 0,
    );
  if (!saved || !valid) throw new Error(`${file} does not hold artefacts. Repair it or move it away, then try again.`);
  return saved;
}

/** The texts with one proposed edit in place, under a version that names the proposal. */
export function withProposal(
  texts: ArtefactTexts,
  proposal: { id: string; artefactId: string; nextText: string },
): ArtefactTexts {
  const next = { ...texts, version: `${texts.version}+${proposal.id}` };
  if (proposal.artefactId === "system_prompt") return { ...next, systemPrompt: proposal.nextText };
  if (proposal.artefactId.startsWith("skill:"))
    return { ...next, skill: { id: proposal.artefactId.slice("skill:".length), text: proposal.nextText } };
  const tool = proposal.artefactId.replace(/^tool_hint:/, "");
  return { ...next, toolHints: { ...texts.toolHints, [tool]: proposal.nextText } };
}

function seeded(seed: Record<string, { kind: RewriteTargetKind; text: string }>): Record<string, StoredArtefact> {
  const at = new Date().toISOString();
  return Object.fromEntries(
    Object.entries(seed).map(([id, { kind, text }]) => [
      id,
      { id, kind, versions: [{ version: 1, text, at, proposalId: null, reason: "starting text" }] },
    ]),
  );
}

export const DEFAULT_ARTEFACTS: Record<string, { kind: RewriteTargetKind; text: string }> = {
  system_prompt: {
    kind: "system_prompt",
    text: "You are a task agent working in a small sandbox workspace. Use the tools to do the task, then answer the user.",
  },
  "skill:task-craft": { kind: "skill", text: "" },
  "tool_hint:write_file": { kind: "tool_hint", text: "" },
  "tool_hint:read_file": { kind: "tool_hint", text: "" },
  "tool_hint:list_files": { kind: "tool_hint", text: "" },
  "tool_hint:search_files": { kind: "tool_hint", text: "" },
};
