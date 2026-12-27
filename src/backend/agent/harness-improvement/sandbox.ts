import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, normalize, sep } from "node:path";
import { isDynamicRecord } from "@dani-dex/contracts/runtime-values";

export type ToolErrorKind = "unknown_tool" | "invalid_arguments" | "not_found" | "refused";

export interface ToolResult {
  ok: boolean;
  text: string;
  errorKind?: ToolErrorKind;
}

export interface SandboxTool {
  name: string;
  /** One line in the prompt: what it does and its arguments. */
  summary: string;
  run(args: unknown): ToolResult;
}

const FILE_TEXT_LIMIT = 4_000;

/**
 * A workspace the evaluation runs in: a temp folder with fixture files, and
 * four file tools. Paths stay inside the folder, and every rejection names why
 * so the classifier can tell a bad argument from a missing file.
 */
export class Sandbox {
  readonly root: string;
  readonly tools: readonly SandboxTool[];

  constructor(fixtures: Record<string, string>) {
    this.root = mkdtempSync(join(tmpdir(), "dani-harness-eval-"));
    for (const [path, content] of Object.entries(fixtures)) this.write(path, content);
    this.tools = [
      {
        name: "list_files",
        summary: 'list_files {"path": "folder, default ."} lists file and folder names in one folder',
        run: (args) => this.list(args),
      },
      {
        name: "read_file",
        summary: 'read_file {"path": "file"} returns the whole text of a file',
        run: (args) => this.read(args),
      },
      {
        name: "write_file",
        summary:
          'write_file {"path": "file", "content": "full new text"} replaces a file with that text, creating folders as needed',
        run: (args) => this.writeTool(args),
      },
      {
        name: "search_files",
        summary: 'search_files {"query": "text"} returns matching lines as file:line: text',
        run: (args) => this.search(args),
      },
    ];
  }

  toolNames(): string[] {
    return this.tools.map((tool) => tool.name);
  }

  run(tool: string, args: unknown): ToolResult {
    const found = this.tools.find((candidate) => candidate.name === tool);
    if (!found) {
      return {
        ok: false,
        text: `error: unknown tool ${tool}. Available: ${this.toolNames().join(", ")}`,
        errorKind: "unknown_tool",
      };
    }
    return found.run(args);
  }

  readText(path: string): string | null {
    const full = this.resolve(path);
    if (full === null || !existsSync(full) || !statSync(full).isFile()) return null;
    return readFileSync(full, "utf8");
  }

  has(path: string): boolean {
    const full = this.resolve(path);
    return full !== null && existsSync(full) && statSync(full).isFile();
  }

  dispose(): void {
    rmSync(this.root, { recursive: true, force: true });
  }

  private write(path: string, content: string): void {
    const full = this.resolve(path);
    if (full === null) return;
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content, "utf8");
  }

  private resolve(path: string): string | null {
    const cleaned = path.trim().replace(/^\.\//, "");
    if (cleaned.length === 0) return null;
    const normalized = normalize(cleaned);
    if (normalized.startsWith("..") || normalized.startsWith(sep) || /^[A-Za-z]:/.test(normalized)) return null;
    return join(this.root, normalized);
  }

  private list(args: unknown): ToolResult {
    const path = stringArg(args, "path") ?? ".";
    const full = this.resolve(path === "." ? "." : path);
    if (full === null) return invalid(`path "${path}" is outside the workspace`);
    if (!existsSync(full)) return { ok: false, text: `error: no such folder: ${path}`, errorKind: "not_found" };
    if (!statSync(full).isDirectory()) return invalid(`"${path}" is a file, not a folder`);
    const entries = readdirSync(full, { withFileTypes: true })
      .map((entry) => (entry.isDirectory() ? `${entry.name}/` : entry.name))
      .sort();
    return { ok: true, text: entries.length === 0 ? "(empty folder)" : entries.join("\n") };
  }

  private read(args: unknown): ToolResult {
    const path = stringArg(args, "path");
    if (path === undefined) return invalid('read_file needs a "path" string');
    const full = this.resolve(path);
    if (full === null) return invalid(`path "${path}" is outside the workspace`);
    if (!existsSync(full)) return { ok: false, text: `error: no such file: ${path}`, errorKind: "not_found" };
    if (statSync(full).isDirectory()) return invalid(`"${path}" is a folder, not a file`);
    const text = readFileSync(full, "utf8");
    return { ok: true, text: text.length > FILE_TEXT_LIMIT ? text.slice(0, FILE_TEXT_LIMIT) : text };
  }

  private writeTool(args: unknown): ToolResult {
    const path = stringArg(args, "path");
    const content = stringArg(args, "content");
    if (path === undefined) return invalid('write_file needs a "path" string');
    if (content === undefined) return invalid('write_file needs a "content" string');
    const full = this.resolve(path);
    if (full === null) return invalid(`path "${path}" is outside the workspace`);
    this.write(path, content);
    return { ok: true, text: `wrote ${content.length} characters to ${path}` };
  }

  private search(args: unknown): ToolResult {
    const query = stringArg(args, "query");
    if (query === undefined || query.length === 0) return invalid('search_files needs a non-empty "query" string');
    const hits: string[] = [];
    const walk = (folder: string): void => {
      for (const entry of readdirSync(folder, { withFileTypes: true })) {
        const full = join(folder, entry.name);
        if (entry.isDirectory()) {
          walk(full);
          continue;
        }
        const lines = readFileSync(full, "utf8").split("\n");
        lines.forEach((line, index) => {
          if (line.toLowerCase().includes(query.toLowerCase())) {
            hits.push(`${full.slice(this.root.length + 1)}:${index + 1}: ${line}`);
          }
        });
      }
    };
    walk(this.root);
    return { ok: true, text: hits.length === 0 ? "(no matches)" : hits.slice(0, 40).join("\n") };
  }
}

function stringArg(args: unknown, key: string): string | undefined {
  if (!isDynamicRecord(args)) return undefined;
  const value = args[key];
  return typeof value === "string" ? value : undefined;
}

function invalid(detail: string): ToolResult {
  return { ok: false, text: `error: invalid arguments: ${detail}`, errorKind: "invalid_arguments" };
}
