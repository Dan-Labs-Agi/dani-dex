import type { LearnedRule } from "../instructions/learned-rules";
import type { ArtefactStore, DEFAULT_ARTEFACTS } from "./artefacts";
import { PUBLISH_HELD_OUT_ID } from "./eval-set";
import { DEFAULT_REPEATS } from "./gate";
import type { RewriteProposal } from "./types";

/** Words that make sense only in the evaluation sandbox. */
const SANDBOX_ONLY = /\bsandbox\b|\blist_files\b/iu;

const TOOL_LEAD: Record<string, string> = {
  "tool_hint:read_file": "When you read a file: ",
  "tool_hint:write_file": "When you write a file: ",
  "tool_hint:list_files": "When you list a folder: ",
  "tool_hint:search_files": "When you search files: ",
};

/**
 * The adopted texts in the form the app's instructions use. The starting text describes the evaluation
 * sandbox, so it stays out. Refused: a text that a scripted model helped to write, one that did not pass
 * the full gate, and one that speaks about the sandbox.
 */
export function publishableRules(
  store: ArtefactStore,
  seed: typeof DEFAULT_ARTEFACTS,
  proposals: readonly RewriteProposal[],
): LearnedRule[] {
  return Object.entries(seed).flatMap(([artefactId, { text: startingText }]) => {
    const learned = store.lineage(artefactId).filter((version) => version.proposalId !== null);
    const sources = learned.map((version) => {
      const proposal = proposals.find((candidate) => candidate.id === version.proposalId);
      if (!proposal?.eval?.adopted) throw new Error(`${artefactId} version ${version.version} has no adopted proposal`);
      if (proposal.route.startsWith("scripted"))
        throw new Error(
          `${artefactId} version ${version.version} comes from the scripted model, which is not evidence`,
        );
      const { heldOutSetId, repeats, safety } = proposal.eval;
      if (heldOutSetId !== PUBLISH_HELD_OUT_ID || !(repeats >= DEFAULT_REPEATS) || !safety?.total)
        throw new Error(
          `${artefactId} version ${version.version} did not pass the full gate. Run improve with --heldout 48 and at least ${DEFAULT_REPEATS} repeats`,
        );
      return { proposal, gate: proposal.eval };
    });
    const [latest] = sources;
    if (!latest) return [];
    const text = store.current(artefactId).replace(startingText, "").trim();
    if (!text) return [];
    if (SANDBOX_ONLY.test(text)) throw new Error(`${artefactId} speaks about the evaluation sandbox: ${text}`);
    const { proposal, gate } = latest;
    return [
      {
        artefactId,
        text: `${TOOL_LEAD[artefactId] ?? ""}${text}`,
        proposalId: proposal.id,
        model: proposal.model,
        heldOut: `${gate.baseline.passed}/${gate.baseline.total} to ${gate.candidate.passed}/${gate.candidate.total}`,
      },
    ];
  });
}
