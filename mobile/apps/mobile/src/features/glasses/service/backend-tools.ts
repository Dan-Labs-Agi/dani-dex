import { type Fetch, request } from "./http";
import type { FunctionDeclaration, ToolArgs, ToolResult } from "./voice-session";

export interface BackendOptions {
  fetch: Fetch;
  /** The saved backend address and device token, read on each call. */
  config: () => { url: string; token: string };
  timeZone: () => string;
  log: (text: string) => void;
  openUrl: (url: string) => void;
}

export interface CloudAppsResult {
  /** Empty when the request worked. */
  error: string;
  apps: { toolkit: string; connected: boolean }[];
}

type Json = Record<string, unknown>;

const NOT_CONFIGURED =
  "The DAN cloud isn't set up. Ask the user to enter the backend address and device token in the app's Settings.";
const ENTER_ADDRESS = "Enter the backend address and the device token, then save.";
const REJECTED = "The device token was rejected. Check it in the app's Settings.";
const UNREACHABLE = "The DAN cloud is unreachable right now. Check the phone's internet.";

const parse = (text: string): Json | null => {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : null;
  } catch {
    return null;
  }
};

const str = (value: unknown): string => (typeof value === "string" ? value : value == null ? "" : String(value));
const bool = (value: unknown): boolean => value === true || value === "true";

function required(args: ToolArgs, key: string): string {
  if (args[key] == null) throw new Error(`No value for ${key}`);
  return str(args[key]);
}

const fn = (
  name: string,
  description: string,
  properties: Record<string, { type: string; description: string }>,
  needed: string[] = [],
): FunctionDeclaration => ({
  name,
  description,
  parameters: { type: "OBJECT", properties, ...(needed.length > 0 ? { required: needed } : {}) },
});

const prop = (type: string, description: string) => ({ type, description });

export const BACKEND_DECLARATIONS: FunctionDeclaration[] = [
  fn("list_emails", "List the user's emails, newest first: sender, subject, date, a short snippet.", {
    max_results: prop("INTEGER", "How many emails (1-10). Default 5."),
  }),
  fn(
    "search_emails",
    "Search the user's Gmail, e.g. from a person or about a subject.",
    {
      query: prop("STRING", "Gmail search, e.g. 'from:rahul', 'subject:invoice newer_than:7d'."),
      max_results: prop("INTEGER", "How many emails (1-10). Default 5."),
    },
    ["query"],
  ),
  fn(
    "read_email",
    "Read the full text of one email by its id from list_emails or search_emails.",
    { id: prop("STRING", "Email id.") },
    ["id"],
  ),
  fn("list_events", "List events on the user's Google Calendar, soonest first.", {
    days: prop("INTEGER", "How many days ahead to look (1-14). Default 7."),
  }),
  fn(
    "create_event",
    "Create a Google Calendar event. FIRST read the title, date, time and any guests back " +
      "to the user and ask them to confirm. Only call this after they clearly say yes, with " +
      "user_confirmed=true. Guests receive an email invitation.",
    {
      title: prop("STRING", "Event title."),
      start: prop(
        "STRING",
        "Local start time, ISO like 2026-11-17T15:00, in the user's local time, no timezone suffix.",
      ),
      end: prop("STRING", "Local end time, ISO, same rule. Default: one hour after start."),
      guests: prop("STRING", "Optional comma-separated guest emails."),
      user_confirmed: prop("BOOLEAN", "True only if the user said yes after hearing the details."),
    },
    ["title", "start", "user_confirmed"],
  ),
  fn(
    "send_email",
    "Send an email from the user's Gmail. FIRST read the recipient, subject and body back " +
      "to the user and ask them to confirm. Only call this after they clearly say yes, with " +
      "user_confirmed=true.",
    {
      to: prop("STRING", "Recipient email address."),
      subject: prop("STRING", "Subject line."),
      body: prop("STRING", "Plain-text body."),
      user_confirmed: prop("BOOLEAN", "True only if the user said yes after hearing the message."),
    },
    ["to", "subject", "body", "user_confirmed"],
  ),
  fn(
    "search_tools",
    "Find what actions any app in the DAN cloud can do (Composio catalog), e.g. for Notion, Slack, " +
      "Drive, GitHub. Returns tool slugs to use with execute_tool, and whether the app is connected.",
    {
      query: prop("STRING", "What to find, e.g. 'notion create page', 'slack send message'."),
      toolkit: prop("STRING", "Optional app name to restrict the search, e.g. 'notion'."),
    },
    ["query"],
  ),
  fn(
    "connect_app",
    "Connect a new app in the DAN cloud. Opens the phone's browser so the user signs in. " +
      "Tell the user their browser is opening and to come back when done.",
    { app_name: prop("STRING", "App name as the user said it, e.g. 'Notion'.") },
    ["app_name"],
  ),
  fn(
    "execute_tool",
    "Run any tool found with search_tools, on an app that is already connected. For anything that " +
      "changes, sends or deletes, FIRST describe exactly what you will do and only call after the user " +
      "clearly says yes, with user_confirmed=true.",
    {
      tool_slug: prop("STRING", "The slug from search_tools, e.g. NOTION_CREATE_PAGE."),
      arguments_json: prop(
        "STRING",
        'JSON object of the tool\'s arguments from its input_schema, e.g. {"title":"Note"}. Empty object if none.',
      ),
      user_confirmed: prop("BOOLEAN", "True only if the user said yes after hearing what you will do."),
    },
    ["tool_slug", "arguments_json"],
  ),
];

const NAMES = new Set(BACKEND_DECLARATIONS.map((declaration) => declaration.name));

/**
 * App actions executed through the DAN backend on ComputeSphere (dan-glasses-api-v0).
 * The app holds only a revocable device token, entered once in Settings.
 * The Composio key and all app OAuth live behind the backend - never in the app.
 * Anything that sends/creates/changes needs the user's spoken "yes" first
 * (user_confirmed=true), enforced again by the backend.
 */
export class BackendTools {
  constructor(private readonly options: BackendOptions) {}

  private get baseUrl(): string {
    return this.options.config().url.trim().replace(/\/+$/, "");
  }

  private get token(): string {
    return this.options.config().token.trim();
  }

  get connected(): boolean {
    return this.baseUrl.startsWith("https://") && this.token.length >= 32;
  }

  private call(path: string, body: Json | null, timeoutMs = 35_000): Promise<{ code: number; json: Json | null }> {
    const headers: Record<string, string> = { authorization: `Bearer ${this.token}` };
    if (body) headers["content-type"] = "application/json";
    return request(
      this.options.fetch,
      `${this.baseUrl}${path}`,
      { method: body ? "POST" : "GET", headers, ...(body ? { body: JSON.stringify(body) } : {}) },
      timeoutMs,
      async (response) => ({ code: response.status, json: parse(await response.text()) }),
    );
  }

  private failed(name: string, error: unknown): void {
    this.options.log(`${name} failed: ${error instanceof Error ? error.name : "Error"}`);
  }

  private errorFor(code: number, json: Json | null): ToolResult {
    if (code === 401) return { error: REJECTED };
    return { error: str(json?.error).trim() || `The cloud could not do that right now (${code}).` };
  }

  /**
   * Text chat with the shared cloud agent - the same conversation the Telegram bot uses,
   * so context carries over between the phone, the bot and the glasses.
   */
  async agentChat(message: string): Promise<ToolResult> {
    if (!this.connected) return { error: NOT_CONFIGURED };
    try {
      // The cloud agent can think for up to a minute on a hard question.
      const { code, json } = await this.call("/v1/agent", { message, conversation_id: "glasses" }, 100_000);
      if (code === 401) return { error: REJECTED };
      if (code < 200 || code >= 300)
        return { error: str(json?.error).trim() || "The cloud agent could not answer right now." };
      return { result: str(json?.reply).trim() || "(no reply)" };
    } catch (error) {
      this.failed("agentChat", error);
      return { error: UNREACHABLE };
    }
  }

  /** The apps of the DAN cloud and whether each is connected, for the glasses screen. */
  async cloudApps(): Promise<CloudAppsResult> {
    const fail = (error: string): CloudAppsResult => ({ error, apps: [] });
    if (!this.connected) return fail(ENTER_ADDRESS);
    try {
      const { code, json } = await this.call("/v1/apps", null);
      if (code === 401) return fail("The device token was rejected. Paste the current token and save.");
      if (code < 200 || code >= 300 || !json) return fail(`The DAN cloud answered ${code}.`);
      const apps = (Array.isArray(json.apps) ? (json.apps as Json[]) : [])
        // An optional app that is not connected (GitHub, for example) is not a problem.
        .filter((app) => !bool(app.optional) || bool(app.connected))
        .map((app) => ({ toolkit: required(app, "toolkit"), connected: bool(app.connected) }));
      return { error: "", apps };
    } catch (error) {
      this.failed("cloudApps", error);
      return fail(UNREACHABLE);
    }
  }

  /** The sign-in page for one cloud app. */
  async connectUrl(toolkit: string): Promise<{ url?: string; error?: string }> {
    if (!this.connected) return { error: ENTER_ADDRESS };
    try {
      const { code, json } = await this.call("/v1/apps/connect", { toolkit });
      const url = str(json?.redirect_url);
      return code === 200 && url.startsWith("https://") ? { url } : (this.errorFor(code, json) as { error: string });
    } catch (error) {
      this.failed("connectUrl", error);
      return { error: UNREACHABLE };
    }
  }

  async run(name: string, args: ToolArgs): Promise<ToolResult> {
    const unreachable =
      "The DAN cloud is unreachable right now. Check the phone's internet and the backend address in Settings.";
    if (!NAMES.has(name)) {
      this.options.log(`Backend ${name} failed: Error`);
      return { error: unreachable };
    }
    if (!this.connected) return { error: NOT_CONFIGURED };
    if (name === "search_tools") return this.searchTools(args);
    if (name === "connect_app") return this.connectApp(args);
    if (name === "execute_tool") return this.executeGeneric(args);
    // Calendar events go to Composio as naive local datetime + IANA timezone; the device supplies the zone.
    const sent =
      name === "create_event" && !("timezone" in args) ? { ...args, timezone: this.options.timeZone() } : args;
    try {
      const { code, json } = await this.call("/v1/tools/execute", { name, arguments: sent });
      if (code === 401) return { error: REJECTED };
      if (code < 200 || code >= 300)
        return { error: str(json?.error).trim() || "The cloud could not do that right now." };
      if (json && "error" in json) return { error: str(json.error) };
      return { result: str(json?.result ?? "Done.").slice(0, 3000) };
    } catch (error) {
      this.failed(`Backend ${name}`, error);
      return { error: unreachable };
    }
  }

  private async searchTools(args: ToolArgs): Promise<ToolResult> {
    try {
      const body: Json = { query: required(args, "query") };
      if (str(args.toolkit).trim()) body.toolkit = str(args.toolkit);
      const { code, json } = await this.call("/v1/tools/search", body);
      if (code !== 200 || !json) return this.errorFor(code, json);
      const tools = Array.isArray(json.tools) ? (json.tools as Json[]) : [];
      if (tools.length === 0) return { result: "No tools found. Try a different wording or connect the app first." };
      const lines = tools.map(
        (tool) =>
          `${str(tool.slug)} (${str(tool.toolkit)}${bool(tool.connected) ? ", connected" : ", NOT connected"}): ` +
          `${str(tool.description).slice(0, 120)}. Schema: ` +
          `${tool.input_schema === undefined ? "{}" : JSON.stringify(tool.input_schema).slice(0, 400)}\n`,
      );
      return { result: `Found tools:\n${lines.join("")}`.slice(0, 3000) };
    } catch (error) {
      this.failed("Backend search_tools", error);
      return { error: "The DAN cloud is unreachable right now." };
    }
  }

  private async connectApp(args: ToolArgs): Promise<ToolResult> {
    try {
      const appName = required(args, "app_name");
      const { code, json } = await this.call("/v1/apps/connect", { toolkit: appName });
      if (code !== 200 || !json) return this.errorFor(code, json);
      const url = str(json.redirect_url);
      if (!url.startsWith("https://")) return { error: `The cloud did not return a sign-in link for ${appName}.` };
      this.options.openUrl(url);
      return {
        result: `The phone's browser is opening the ${appName} sign-in now. Tell the user to finish it there and come back. It may take a minute.`,
      };
    } catch (error) {
      this.failed("Backend connect_app", error);
      return { error: "The DAN cloud is unreachable right now." };
    }
  }

  private async executeGeneric(args: ToolArgs): Promise<ToolResult> {
    try {
      const slug = required(args, "tool_slug");
      const parsed = parse(str(args.arguments_json).trim() || "{}");
      if (!parsed) return { error: "arguments_json was not valid JSON; build it from the tool's input_schema." };
      const body: Json = { slug, arguments: parsed };
      if (bool(args.user_confirmed)) body.user_confirmed = true;
      const { code, json } = await this.call("/v1/tools/execute", body);
      if (code !== 200 || !json) return this.errorFor(code, json);
      return { result: (str(json.result).trim() ? str(json.result) : "Done.").slice(0, 3000) };
    } catch (error) {
      this.failed("Backend execute_tool", error);
      return { error: "The DAN cloud is unreachable right now." };
    }
  }
}
