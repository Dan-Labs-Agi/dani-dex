import {
  COMPOSIO_MCP_URL,
  type ComposioApp,
  type ComposioConnectState,
  decodeComposioApps,
  decodeComposioSlugs,
} from "@openbot/contracts/composio-apps";
import type { McpServerConfig } from "@openbot/contracts/ipc";
import { withoutMcpAccountFragment } from "@openbot/contracts/mcp-accounts";
import { isDynamicRecord, isNumber } from "@openbot/contracts/runtime-values";
import { sourceText } from "@openbot/i18n/source";
import { createOpenBotLogger, toLogValue } from "@openbot/logging";
import { runCauseEffect } from "../../backend/effect-boundary";
import type { McpToolArguments } from "../../backend/mcp/mcp-probe";
import { readPreferenceFile, writePreferenceFile } from "../preference-file";
import { readComposioConnection } from "./composio-connection";

const logger = createOpenBotLogger("composio-apps");

const APP_LIST_URL = "https://docs.composio.dev/data/toolkits-list.json";
const APP_LIST_LIFETIME_MS = 60 * 60 * 1000;
const APP_LIST_TIMEOUT_MS = 20_000;
const APP_LIST_ATTEMPTS = 3;
const CONNECT_WAIT_MS = 5 * 60 * 1000;
const CONNECT_POLL_MS = 4_000;

type ToolOutcome = { result: unknown } | { error: string };

export interface ComposioAppsOptions {
  path: string;
  listPath: string;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  servers: () => readonly McpServerConfig[];
  callTool: (config: McpServerConfig, name: string, args: McpToolArguments) => Promise<ToolOutcome>;
  openExternal: (url: string) => Promise<unknown>;
}

export class ComposioAppsService {
  readonly #options: ComposioAppsOptions;
  readonly #waits = new Map<string, AbortController>();
  #apps: { loadedAt: number; list: ComposioApp[] } | null = null;
  #downloading: Promise<ComposioApp[]> | null = null;

  constructor(options: ComposioAppsOptions) {
    this.#options = options;
  }

  async apps(): Promise<ComposioApp[]> {
    this.#apps ??= await this.#savedApps();
    if (!this.#apps) return this.#download();
    if (Date.now() - this.#apps.loadedAt > APP_LIST_LIFETIME_MS) void this.#download().catch(() => undefined);
    return this.#apps.list;
  }

  #download(): Promise<ComposioApp[]> {
    this.#downloading ??= this.#fetchApps().finally(() => {
      this.#downloading = null;
    });
    return this.#downloading;
  }

  async #fetchApps(): Promise<ComposioApp[]> {
    for (let attempt = 1; attempt <= APP_LIST_ATTEMPTS; attempt += 1) {
      try {
        const response = await this.#options.fetch(APP_LIST_URL, {
          credentials: "omit",
          headers: { accept: "application/json" },
          signal: AbortSignal.timeout(APP_LIST_TIMEOUT_MS),
        });
        if (!response.ok) throw new Error(`Composio app list HTTP ${response.status}.`);
        const list = decodeComposioApps(await response.json());
        if (list.length === 0) throw new Error("The Composio app list is empty.");
        this.#apps = { loadedAt: Date.now(), list };
        await runCauseEffect(writePreferenceFile(this.#options.listPath, { version: 1, ...this.#apps })).catch(
          (error) => logger.warn("The Composio app list was not saved.", toLogValue(error)),
        );
        return list;
      } catch (error) {
        logger.warn("The Composio app list did not load.", { attempt, error: toLogValue(error) });
      }
    }
    throw new Error(sourceText("error.mcp.composioListFailed"));
  }

  #savedApps(): Promise<{ loadedAt: number; list: ComposioApp[] } | null> {
    return runCauseEffect(
      readPreferenceFile(this.#options.listPath, (value) => {
        if (!isDynamicRecord(value) || value.version !== 1 || !isNumber(value.loadedAt)) return null;
        const list = decodeComposioApps(value.list);
        return list.length > 0 ? { loadedAt: value.loadedAt, list } : null;
      }),
    ).catch(() => null);
  }

  async connected(): Promise<string[]> {
    if (!this.#server()) return [];
    return this.#saved();
  }

  async connect(slug: string): Promise<ComposioConnectState> {
    const connection = await this.#connection("COMPOSIO_MANAGE_CONNECTIONS", slug);
    if (connection?.active) {
      await this.#save(slug);
      return "connected";
    }
    if (!connection?.url) {
      logger.warn("Composio gave no connection page.", { slug });
      throw new Error(sourceText("error.mcp.composioNoPage"));
    }
    await this.#options.openExternal(connection.url);
    return "opened";
  }

  async waitUntilConnected(slug: string): Promise<boolean> {
    this.#waits.get(slug)?.abort();
    const wait = new AbortController();
    this.#waits.set(slug, wait);
    const deadline = Date.now() + CONNECT_WAIT_MS;
    try {
      while (Date.now() < deadline && !wait.signal.aborted) {
        await new Promise((resolve) => setTimeout(resolve, CONNECT_POLL_MS));
        if (wait.signal.aborted) return false;
        const connection = await this.#connection("COMPOSIO_WAIT_FOR_CONNECTIONS", slug).catch(() => null);
        if (connection?.failed) return false;
        if (!connection?.active) continue;
        await this.#save(slug);
        return true;
      }
      return false;
    } finally {
      if (this.#waits.get(slug) === wait) this.#waits.delete(slug);
    }
  }

  close(): void {
    for (const wait of this.#waits.values()) wait.abort();
  }

  #server(): McpServerConfig | undefined {
    return this.#options
      .servers()
      .find((config) => config.transport === "http" && withoutMcpAccountFragment(config.url) === COMPOSIO_MCP_URL);
  }

  async #connection(tool: string, slug: string) {
    const server = this.#server();
    if (!server) throw new Error(sourceText("error.mcp.composioSignInFirst"));
    const call = () => this.#options.callTool(server, tool, { toolkits: [slug] });
    const first = await call();
    const outcome = "error" in first ? await call() : first;
    if ("error" in outcome) throw new Error(outcome.error);
    const connection = readComposioConnection(outcome.result, slug);
    logger.info("Composio answered a connection request.", {
      tool,
      slug,
      read: connection !== null,
      active: connection?.active ?? false,
      page: Boolean(connection?.url),
    });
    return connection;
  }

  #saved(): Promise<string[]> {
    return runCauseEffect(
      readPreferenceFile(this.#options.path, (value) =>
        isDynamicRecord(value) && value.version === 1 ? decodeComposioSlugs(value.connected) : [],
      ),
    ).catch(() => []);
  }

  async #save(slug: string): Promise<void> {
    const connected = await this.#saved();
    if (connected.includes(slug)) return;
    await runCauseEffect(writePreferenceFile(this.#options.path, { version: 1, connected: [...connected, slug] }));
  }
}
