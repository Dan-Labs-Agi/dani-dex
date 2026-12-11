import { BUILTIN_TOOL_CATALOG } from "./src/backend/agent/tool-catalog";
const names = BUILTIN_TOOL_CATALOG.map((t) => t.name).sort();
console.log(names.length);
console.log(names.join("\n"));
