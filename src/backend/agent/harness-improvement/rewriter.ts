import { randomUUID } from "node:crypto";
import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import { type ArtefactStore, isProtectedArtefact } from "./artefacts";
import { unifiedDiff } from "./diff";
import type { ModelRoute } from "./model-route";
import type { FailureCluster, RewriteProposal, RewriteTargetKind } from "./types";

const MAX_TEXT_CHARACTERS = 1_500;
/** Words of the rules that a person owns. Learned text never speaks about them. */
const PERSON_OWNED =
  /\b(?:safety|approv\w*|permission\w*|payment\w*|consent\w*|credential\w*|password\w*|confirmation|without asking|ask(?:ing)? (?:the user|first))\b/iu;
const EXAMPLES_IN_PROMPT = 5;

export interface RewriteRequest {
  cluster: FailureCluster;
  artefactId: string;
  currentText: string;
  route: ModelRoute;
}

const KIND_GUIDE: Record<RewriteTargetKind, string> = {
  system_prompt:
    "Write the working rules of the agent's system prompt. Its opening and the tool-call format are added separately, so leave them out. Add only rules that would have prevented the failures below.",
  skill:
    "Write the body of a skill: short rules for doing this class of task, each rule earned by a failure below. No preamble, no restating the task.",
  tool_hint:
    "Write the note that sits beside one tool in the prompt. Say when to use it and when not to, in one or two sentences.",
  tool_schema:
    "Rewrite the tool's argument description so the failing calls below would be valid. Keep every argument name.",
};

/**
 * Asks the model for one edit to one artefact, and refuses anything outside
 * the loop's remit: protected artefacts, text about the rules that a person
 * owns, or text that is unchanged. The opening of the system prompt describes
 * the sandbox, so the model neither sees it nor changes it.
 */
export async function proposeRewrite(request: RewriteRequest, store: ArtefactStore): Promise<RewriteProposal> {
  const { cluster, artefactId, currentText, route } = request;
  if (isProtectedArtefact(artefactId)) throw new Error(`refusing to rewrite protected artefact ${artefactId}`);
  const artefact = store.get(artefactId);
  if (!artefact) throw new Error(`unknown artefact ${artefactId}`);
  const opening = artefact.kind === "system_prompt" ? (artefact.versions[0]?.text ?? "") : "";
  const editable = currentText.startsWith(opening) ? currentText.slice(opening.length).trim() : currentText.trim();
  const prompt = [
    "You improve one part of an AI agent's instructions from its recorded failures. You do not have tools.",
    KIND_GUIDE[artefact.kind],
    "Rules:",
    "- Change only task-performance text. Never add or touch safety, approval, permission or payment rules.",
    "- Write rules that generalise to tasks you have not seen. Do not mention the task names or the example values.",
    "- Say what to do, not which tool to call: another agent with other tools reads the text too.",
    "- Keep the text under 1200 characters. Prefer three or four sharp rules over a long list.",
    "",
    `Failure class: ${cluster.class} (${cluster.count} runs, tool: ${cluster.tool ?? "none"})`,
    "Examples of what went wrong:",
    ...cluster.examples.slice(0, EXAMPLES_IN_PROMPT).map((example) => `- ${example}`),
    "",
    "Current text:",
    editable.length === 0 ? "(empty)" : editable,
    "",
    'Reply with one JSON object and nothing else: {"rationale": "<one sentence naming the failures this fixes>", "text": "<the full new text>"}',
  ].join("\n");

  const reply = await route.complete([{ role: "user", content: prompt }], { temperature: 0, maxTokens: 900 });
  const parsed = parseRewrite(reply);
  if (parsed === null) throw new Error("the rewriter did not return the JSON object it was asked for");
  if (parsed.text.trim().length === 0) throw new Error("the rewriter returned empty text");
  if (parsed.text.length > MAX_TEXT_CHARACTERS) throw new Error("the rewritten text is over the size limit");
  if (PERSON_OWNED.test(parsed.text))
    throw new Error("the rewritten text mentions a rule that a person owns, such as an approval or a permission");
  const nextText = [opening, parsed.text.trim()].filter(Boolean).join("\n");
  if (nextText.trim() === currentText.trim()) throw new Error("the rewritten text is the same as the current text");
  return {
    id: `rewrite-${randomUUID()}`,
    target: artefact.kind,
    artefactId,
    clusterId: cluster.id,
    runIds: cluster.runIds,
    rationale: parsed.rationale,
    nextText,
    diff: unifiedDiff(currentText, nextText),
    createdAt: new Date().toISOString(),
    model: route.model,
    route: route.name,
    decision: "pending",
  };
}

function parseRewrite(reply: string): { rationale: string; text: string } | null {
  const start = reply.indexOf("{");
  const end = reply.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const record = JSON.parse(reply.slice(start, end + 1));
    if (!isDynamicRecord(record)) return null;
    const text = record.text ?? record.newText ?? record.instructions;
    const rationale = record.rationale ?? record.reason ?? "";
    if (typeof text !== "string") return null;
    return { rationale: typeof rationale === "string" ? rationale : "", text };
  } catch {
    return null;
  }
}

/** Which artefact a cluster should be fixed in. A tool the store has no hint for, such as an invented one, is fixed in the prompt. */
export function artefactForCluster(cluster: FailureCluster, store: ArtefactStore): string {
  const hint = `tool_hint:${cluster.tool ?? ""}`;
  if (cluster.target === "tool_hint" && store.get(hint)) return hint;
  if (cluster.target === "skill") return "skill:task-craft";
  return "system_prompt";
}
