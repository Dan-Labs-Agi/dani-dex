import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { learnedRulesSection } from "../instructions/learned-rules";
import { ArtefactStore, DEFAULT_ARTEFACTS } from "./artefacts";
import { publishableRules } from "./publish";
import type { EvalOutcome, RewriteProposal } from "./types";

function outcome(passed: number): EvalOutcome {
  return { artefactVersion: "v", passed, total: 48, scored: 48, results: [] };
}

function adopted(artefactId: string, nextText: string, route = "nebius"): RewriteProposal {
  return {
    id: `rewrite-${artefactId}`,
    target: "skill",
    artefactId,
    clusterId: "c",
    runIds: [],
    rationale: "because",
    nextText,
    diff: "",
    createdAt: "",
    model: "some-model",
    route,
    decision: "adopted",
    eval: {
      proposalId: "p",
      heldOutSetId: "h",
      baseline: outcome(20),
      candidate: outcome(27),
      delta: 7,
      threshold: 5,
      regressions: [],
      adopted: true,
      reason: "",
      evaluatedAt: "",
    },
  };
}

function storeWith(proposal: RewriteProposal): ArtefactStore {
  const store = new ArtefactStore(mkdtempSync(join(tmpdir(), "publish-")), DEFAULT_ARTEFACTS);
  store.apply(proposal.artefactId, proposal.nextText, proposal.id, proposal.rationale);
  return store;
}

describe("publishableRules", () => {
  it("publishes an adopted prompt without the sandbox text and puts it in the app section", () => {
    const start = DEFAULT_ARTEFACTS.system_prompt?.text ?? "";
    const proposal = adopted("system_prompt", `${start}\nRead a file before you change it.`);
    const rules = publishableRules(storeWith(proposal), DEFAULT_ARTEFACTS, [proposal]);
    expect(rules).toMatchObject([{ text: "Read a file before you change it.", heldOut: "20/48 to 27/48" }]);
    expect(learnedRulesSection(rules)).toContain("Read a file before you change it.");
  });

  it("publishes nothing after a rollback", () => {
    const proposal = adopted("skill:task-craft", "Read first.");
    const store = storeWith(proposal);
    store.rollback("skill:task-craft");
    expect(publishableRules(store, DEFAULT_ARTEFACTS, [proposal])).toEqual([]);
    expect(learnedRulesSection([])).toEqual([]);
  });

  it("refuses a rewrite that only the scripted model supports", () => {
    const proposal = adopted("skill:task-craft", "Read first.", "scripted+budget");
    expect(() => publishableRules(storeWith(proposal), DEFAULT_ARTEFACTS, [proposal])).toThrow(/scripted/);
  });
});
