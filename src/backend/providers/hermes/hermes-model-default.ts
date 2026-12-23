import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";
import { isMap, parseDocument } from "yaml";

/**
 * Hermes refuses to store a session whose policy has no model, so a private home with no model.default
 * cannot open a session at all. The managed model route, when there is one, overrides this value; it only
 * has to exist. A model the user already set stays theirs.
 */
const HERMES_PLACEHOLDER_MODEL = "dani-auto";

export function ensureModelDefault(path: string, model: string = HERMES_PLACEHOLDER_MODEL): boolean {
  let text = "";
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    if (!isDynamicRecord(error) || error.code !== "ENOENT") return false;
  }
  const doc = parseDocument(text);
  if (doc.errors.length > 0) return false;
  if (doc.contents !== null && !isMap(doc.contents)) return false;
  const current = doc.getIn(["model", "default"]);
  if (typeof current === "string" && current.trim() !== "") return false;
  const existing = doc.getIn(["model"]);
  // A bare string is Hermes's short form of model.default.
  if (typeof existing === "string" && existing.trim() !== "") return false;
  if (existing !== undefined && existing !== null && !isMap(existing)) return false;
  doc.setIn(["model", "default"], model);
  try {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    const temporary = `${path}.${process.pid}.tmp`;
    writeFileSync(temporary, String(doc), { mode: 0o600 });
    renameSync(temporary, path);
    return true;
  } catch {
    return false;
  }
}
