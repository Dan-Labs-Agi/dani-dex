import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CONTEXT_IMPORT_PROMPTS, CONTEXT_IMPORT_SOURCES } from "@dani-dex/contracts/context-import-prompts";
import { describe, expect, it } from "vitest";
import { type ImportProvider, parseImport } from "./context-import";

const PROVIDERS: Record<(typeof CONTEXT_IMPORT_SOURCES)[number], ImportProvider> = {
  instinct: "Instinct",
  "grok-bot": "Grok Bot",
  chatgpt: "ChatGPT",
  claude: "Claude",
};

describe("context import prompts", () => {
  for (const source of CONTEXT_IMPORT_SOURCES) {
    it(`${source}: the module matches its .txt file`, () => {
      const file = resolve(
        import.meta.dirname,
        `../../../../../packages/contracts/prompts/context-import/${source}.txt`,
      );
      expect(CONTEXT_IMPORT_PROMPTS[source]).toBe(readFileSync(file, "utf8"));
    });
    it(`${source}: asks for the five kinds, no secrets, and the reply form parses`, () => {
      const prompt = CONTEXT_IMPORT_PROMPTS[source];
      for (const kind of ["[fact]", "[preference]", "[project]", "[person]", "[tone]"]) expect(prompt).toContain(kind);
      expect(prompt).toContain("passwords, API keys");
      expect(prompt).not.toContain("\u2014");
      const reply = [
        "- [preference] Short answers first | Source: saved memory | Uncertainty: none known; coverage: partial",
        "- [project] Building a desktop app | Source: this chat | Uncertainty: possibly outdated; coverage: partial",
      ].join("\n");
      const parsed = parseImport(reply, PROVIDERS[source]);
      expect(parsed.entries).toHaveLength(2);
      expect(parsed.rejected).toHaveLength(0);
    });
  }
});
