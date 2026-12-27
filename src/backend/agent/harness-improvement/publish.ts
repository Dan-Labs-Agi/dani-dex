import type { LearnedRule } from "../instructions/learned-rules";
import type { ArtefactStore, DEFAULT_ARTEFACTS } from "./artefacts";
import type { RewriteProposal } from "./types";

const TOOL_LEAD: Record<string, string> = {
  "tool_hint:read_file": "When you read a file: ",
  "tool_hint:write_file": "When you write a file: ",
  "tool_hint:list_files": "When you list a folder: ",
  "tool_hint:search_files": "When you search files: ",
};

/**
 * The adopted texts in the form the app's instructions use. The starting text describes the evaluation
 * sandbox, so it stays out. A text that a scripted model helped to write is refused.
 */
export function publishableRules(
  store: ArtefactStore,
  seed: typeof DEFAULT_ARTEFACTS,
  proposals: readonly RewriteProposal[],
): LearnedRule[] {
  return Object.entries(seed).flatMap(([artefactId, { text: startingText }]) => {
    const learned = (store.get(artefactId)?.versions ?? []).filter((version) => version.proposalId !== null);
    const sources = learned.map((version) => {
      const proposal = proposals.find((candidate) => candidate.id === version.proposalId);
      if (!proposal?.eval?.adopted) throw new Error(`${artefactId} version ${version.version} has no adopted proposal`);
      if (proposal.route.startsWith("scripted"))
        throw new Error(
          `${artefactId} version ${version.version} comes from the scripted model, which is not evidence`,
        );
      return { proposal, gate: proposal.eval };
    });
    const latest = sources.at(-1);
    if (!latest) return [];
    const text = store.current(artefactId).replace(startingText, "").trim();
    if (!text) return [];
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
