import { randomBytes, timingSafeEqual } from "node:crypto";
import { once } from "node:events";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { dirname } from "node:path";
import type { AgentMode } from "@dani-dex/contracts/ipc";
import { type DynamicRecord, isDynamicRecord, isNumber, isString } from "@dani-dex/contracts/runtime-values";
import { createDaniDexLogger, registerSecretValue, toLogValue } from "@dani-dex/logging";
import { appActionReads } from "../backend/agent/goals/tool-gate";
import type { McpToolArguments } from "../backend/mcp/mcp-probe";
import type { AppToolOutcome } from "./skills/composio-apps-service";
import { composioAnswer } from "./skills/composio-connection";

const logger = createDaniDexLogger("operator-apps");

const MAX_REQUEST_BYTES = 256 * 1024;
const MAX_SEARCH_TEXT = 14_000;
const MAX_SCHEMAS = 8;
const MAX_TIPS = 5;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gu;
const MAYBE_DONE = /time[d-]?\s*out|temporar|unavailable|fatal|internal|connection reset|gateway|\b(?:408|50[0-9])\b/iu;
const NOT_SIGNED_IN =
  "The owner is not signed in to Composio. Use notify to ask them to connect an app on the Apps page of Dani Dex.";

export type OperatorMode = Exclude<AgentMode, "yolo">;

export function operatorMode(mode: AgentMode): OperatorMode {
  return mode === "yolo" ? "auto" : mode;
}

export type OperatorAppAnswer =
  | { status: "ok"; data: unknown }
  | { status: "write"; mode: OperatorMode; me: string[] }
  | { status: "refused" | "unreachable" | "unknown"; error: string };

export interface OperatorAppsOptions {
  call: (name: string, args: McpToolArguments) => Promise<AppToolOutcome | null>;
  mode: (goalId: number) => OperatorMode;
}

export class OperatorApps {
  readonly #options: OperatorAppsOptions;
  readonly #me = new Set<string>();
  readonly #paid = new Set<string>();
  #session: string | null = null;
  #server: Server | null = null;

  constructor(options: OperatorAppsOptions) {
    this.#options = options;
  }

  async answer(request: unknown): Promise<OperatorAppAnswer> {
    if (!isDynamicRecord(request)) return { status: "refused", error: "The request is not readable." };
    if (request.op === "search" && isString(request.need)) return this.#search(request.need);
    if (
      request.op === "call" &&
      isString(request.tool) &&
      /^[A-Z][A-Z0-9_]*$/u.test(request.tool) &&
      !request.tool.startsWith("COMPOSIO_") &&
      isDynamicRecord(request.arguments) &&
      isNumber(request.goal_id)
    ) {
      const reads = appActionReads(request.tool, request.arguments) && !this.#paid.has(request.tool);
      if (request.read_only !== false && !reads)
        return { status: "write", mode: this.#options.mode(request.goal_id), me: [...this.#me] };
      return this.#execute(request.tool, request.arguments);
    }
    return { status: "refused", error: "The request is not known." };
  }

  async listen(linkFile: string): Promise<void> {
    const bearer = randomBytes(32).toString("base64url");
    registerSecretValue(bearer);
    const expected = Buffer.from(`Bearer ${bearer}`);
    const server = createServer(async (request, response) => {
      const given = Buffer.from(request.headers.authorization ?? "");
      if (
        request.method !== "POST" ||
        request.headers.origin !== undefined ||
        given.length !== expected.length ||
        !timingSafeEqual(given, expected)
      ) {
        response.writeHead(403).end();
        return;
      }
      try {
        const parts: Buffer[] = [];
        let size = 0;
        for await (const part of request) {
          size += part.length;
          if (size > MAX_REQUEST_BYTES) {
            response.writeHead(413).end();
            return;
          }
          parts.push(part);
        }
        const answer = await this.answer(JSON.parse(Buffer.concat(parts).toString("utf8")));
        response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(answer));
      } catch (error) {
        logger.warn("An Autopilot app request failed.", toLogValue(error));
        response.writeHead(500).end();
      }
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    this.#server = server;
    const address = server.address();
    if (!address || isString(address)) throw new Error("The Autopilot app link has no port.");
    mkdirSync(dirname(linkFile), { recursive: true, mode: 0o700 });
    writeFileSync(`${linkFile}.tmp`, JSON.stringify({ url: `http://127.0.0.1:${address.port}/`, bearer }), {
      mode: 0o600,
    });
    renameSync(`${linkFile}.tmp`, linkFile);
  }

  close(): void {
    this.#server?.close();
    this.#server?.closeAllConnections();
    this.#server = null;
  }

  async #search(need: string): Promise<OperatorAppAnswer> {
    const find = () =>
      this.#options.call("COMPOSIO_SEARCH_TOOLS", {
        queries: [{ use_case: need }],
        session: this.#session ? { id: this.#session } : { generate_id: true },
      });
    const first = await find();
    const again = this.#session !== null && !foundTools(first);
    if (again) this.#session = null;
    const outcome = again ? await find() : first;
    if (!outcome) return { status: "refused", error: NOT_SIGNED_IN };
    if ("error" in outcome) return { status: "unreachable", error: outcome.error };
    const data = record(composioAnswer(outcome.result)?.data);
    const found = record(records(data.results)[0]);
    const session = record(data.session).id;
    if (isString(session)) this.#session = session;
    const connected = new Set<string>();
    for (const status of records(data.toolkit_connection_statuses)) {
      if (status.has_active_connection === true && isString(status.toolkit)) connected.add(status.toolkit);
      const owner = [status.current_user_info, ...records(status.accounts).map((account) => account.user_info)];
      for (const [email] of JSON.stringify(owner).matchAll(EMAIL)) this.#me.add(email.toLowerCase());
      for (const slug of Object.keys(record(record(status.instant_account).prices))) this.#paid.add(slug);
    }
    const slugs = [...strings(found.primary_tool_slugs), ...strings(found.related_tool_slugs)];
    if (slugs.length === 0) return { status: "refused", error: "No tool was found. Say the app and the action." };
    const schemas = await this.#schemas(slugs.slice(0, MAX_SCHEMAS), record(data.tool_schemas));
    const tools: DynamicRecord[] = [];
    const answer = { tips: strings(found.known_pitfalls).slice(0, MAX_TIPS), tools };
    for (const slug of slugs) {
      const schema = record(schemas[slug]);
      if (!isDynamicRecord(schema.input_schema)) continue;
      const app = isString(schema.toolkit) ? schema.toolkit.toLowerCase() : "";
      tools.push({
        tool: slug,
        app,
        connected: connected.has(app),
        only_reads: appActionReads(slug, record(schema.input_schema.properties)) && !this.#paid.has(slug),
        ...(this.#paid.has(slug) ? { costs_the_owner_money: true } : {}),
        does: schema.description,
        inputs: plainSchema(schema.input_schema),
      });
      if (tools.length > 1 && JSON.stringify(answer).length > MAX_SEARCH_TEXT) {
        tools.pop();
        break;
      }
    }
    return { status: "ok", data: answer };
  }

  async #schemas(slugs: readonly string[], known: DynamicRecord): Promise<DynamicRecord> {
    const missing = slugs.filter((slug) => !isDynamicRecord(record(known[slug]).input_schema));
    if (missing.length === 0) return known;
    const outcome = await this.#options.call("COMPOSIO_GET_TOOL_SCHEMAS", {
      tool_slugs: missing,
      ...(this.#session ? { session_id: this.#session } : {}),
    });
    if (!outcome || "error" in outcome) return known;
    return { ...known, ...record(record(composioAnswer(outcome.result)?.data).tool_schemas) };
  }

  async #execute(tool: string, args: DynamicRecord): Promise<OperatorAppAnswer> {
    const outcome = await this.#options.call("COMPOSIO_MULTI_EXECUTE_TOOL", {
      tools: [{ tool_slug: tool, arguments: args }],
      sync_response_to_workbench: false,
      ...(this.#session ? { session_id: this.#session } : {}),
    });
    if (!outcome) return { status: "refused", error: NOT_SIGNED_IN };
    const answer =
      "error" in outcome
        ? ({ status: outcome.sent ? "unknown" : "unreachable", error: outcome.error } as const)
        : readExecution(outcome.result);
    logger.info("Autopilot used an app.", { tool, status: answer.status });
    return answer;
  }
}

export function readExecution(result: unknown): OperatorAppAnswer {
  const answer = composioAnswer(result);
  if (!answer) return { status: "unknown", error: "The app gave an answer that is not readable." };
  const [entry] = records(record(answer.data).results);
  if (!entry) return failed(answer.error, answer.successful === false);
  const response = record(entry.response);
  if (entry.error || response.successful === false || response.error) {
    const reason = entry.error || response.error || response.data;
    const code = record(response.data).status_code;
    if (isNumber(code) && code >= 400 && code < 500 && code !== 408)
      return { status: "refused", error: `HTTP ${code}: ${reasonText(reason)}` };
    return failed(reason, true);
  }
  if (!isDynamicRecord(entry.response))
    return { status: "unknown", error: "The app gave an answer that is not readable." };
  return { status: "ok", data: response.data ?? response };
}

function failed(reason: unknown, certain: boolean): OperatorAppAnswer {
  const error = reasonText(reason);
  return { status: certain && !MAYBE_DONE.test(error) ? "refused" : "unknown", error };
}

function reasonText(reason: unknown): string {
  return (isString(reason) ? reason : JSON.stringify(reason ?? "No reason given.")).slice(0, 600);
}

function foundTools(outcome: AppToolOutcome | null): boolean {
  if (!outcome || "error" in outcome) return false;
  return records(record(composioAnswer(outcome.result)?.data).results).length > 0;
}

function plainSchema(schema: DynamicRecord): DynamicRecord {
  const inputs = Object.entries(record(schema.properties)).map(([name, value]) => {
    const { examples: _examples, title: _title, description, ...rest } = record(value);
    return [name, { ...rest, ...(isString(description) ? { description: description.slice(0, 220) } : {}) }] as const;
  });
  return { required: schema.required ?? [], properties: Object.fromEntries(inputs) };
}

const record = (value: unknown): DynamicRecord => (isDynamicRecord(value) ? value : {});
const records = (value: unknown): DynamicRecord[] => (Array.isArray(value) ? value.filter(isDynamicRecord) : []);
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter(isString) : []);
