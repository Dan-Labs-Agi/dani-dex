import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const SOURCES = ["instinct", "grok-bot", "chatgpt", "claude"] as const;
const root = resolve(import.meta.dirname, "..");
const header =
  "// Generated from packages/contracts/prompts/context-import/*.txt. Edit the .txt files, then run: bun scripts/sync-context-import-prompts.ts\n";
const names = SOURCES.map((name) => `"${name}"`).join(", ");
const lines = SOURCES.map((name) => {
  const text = readFileSync(resolve(root, `packages/contracts/prompts/context-import/${name}.txt`), "utf8");
  return `  "${name}": ${JSON.stringify(text)},`;
});
writeFileSync(
  resolve(root, "packages/contracts/src/context-import-prompts.ts"),
  `${header}export const CONTEXT_IMPORT_SOURCES = [${names}] as const;\nexport type ContextImportSource = (typeof CONTEXT_IMPORT_SOURCES)[number];\n\nexport const CONTEXT_IMPORT_PROMPTS: Record<ContextImportSource, string> = {\n${lines.join("\n")}\n};\n`,
);
