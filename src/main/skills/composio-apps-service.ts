import {
  COMPOSIO_MCP_URL,
  type ComposioApp,
  type ComposioConnectState,
  type ComposioStatus,
  decodeComposioApps,
  decodeComposioSlugs,
} from "@dani-dex/contracts/composio-apps";
import type { McpServerConfig } from "@dani-dex/contracts/ipc";
import { withoutMcpAccountFragment } from "@dani-dex/contracts/mcp-accounts";
import { isDynamicRecord, isNumber } from "@dani-dex/contracts/runtime-values";
import { sourceText } from "@dani-dex/i18n/source";
import { createDaniDexLogger, toLogValue } from "@dani-dex/logging";
import { runCauseEffect } from "../../backend/effect-boundary";
import type { McpToolArguments } from "../../backend/mcp/mcp-probe";
import { readPreferenceFile, writePreferenceFile } from "../preference-file";
import { readComposioConnection } from "./composio-connection";

const logger = createDaniDexLogger("composio-apps");

const APP_LIST_URL = "https://docs.composio.dev/data/toolkits-list.json";
const APP_LIST_LIFETIME_MS = 60 * 60 * 1000;
const APP_LIST_TIMEOUT_MS = 20_000;
const APP_LIST_ATTEMPTS = 3;
const CONNECT_WAIT_MS = 5 * 60 * 1000;
const CONNECT_POLL_MS = 4_000;

export type AppToolOutcome = { result: unknown } | { error: string; sent?: boolean };

export interface ComposioAppsOptions {
  path: string;
  listPath: string;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  servers: () => readonly McpServerConfig[];
  callTool: (config: McpServerConfig, name: string, args: McpToolArguments) => Promise<AppToolOutcome>;
  openExternal: (url: string) => Promise<unknown>;
}

export class ComposioAppsService {
  readonly #options: ComposioAppsOptions;
  readonly #waits = new Map<string, AbortController>();
  #writing: Promise<unknown> = Promise.resolve();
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

  async status(wanted: readonly string[]): Promise<ComposioStatus> {
    const list = await this.apps();
    const found = new Map<string, ComposioApp>();
    const unknown: string[] = [];
    for (const text of wanted) {
      const key = appKey(text);
      const app = list.find((item) => item.slug === text || appKey(item.slug) === key || appKey(item.name) === key);
      if (app) found.set(app.slug, app);
      else unknown.push(text);
    }
    const slugs = [...found.keys()];
    const server = this.#server();
    const saved = server ? await this.#saved() : [];
    const answer =
      server && slugs.length > 0
        ? await this.#options.callTool(server, "COMPOSIO_MANAGE_CONNECTIONS", {
            toolkits: slugs.map((name) => ({ name, action: "list" })),
          })
        : null;
    const live = new Map<string, boolean>();
    if (answer && "result" in answer)
      for (const slug of slugs) {
        const connection = readComposioConnection(answer.result, slug);
        if (connection) live.set(slug, connection.active);
      }
    if (live.size > 0) await this.#saveAll(live);
    return {
      signedIn: server !== undefined,
      checked: live.size === slugs.length,
      apps: [...found.values()].map(({ slug, name }) => ({
        slug,
        name,
        connected: live.get(slug) ?? saved.includes(slug),
      })),
      unknown,
    };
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

  signedIn(): boolean {
    return this.#server() !== undefined;
  }

  async call(name: string, args: McpToolArguments): Promise<AppToolOutcome | null> {
    void this.apps().catch(() => undefined);
    const server = this.#server();
    return server ? this.#options.callTool(server, name, args) : null;
  }

  appName(slug: string): string {
    const key = slug.toLowerCase();
    const list = this.#apps?.list ?? [];
    const app = list
      .filter((item) => key === item.slug || key.startsWith(`${item.slug}_`))
      .sort((left, right) => right.slug.length - left.slug.length)[0];
    if (app) return app.name;
    const word = key.split("_")[0] ?? "";
    return word.charAt(0).toUpperCase() + word.slice(1);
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

  #save(slug: string): Promise<void> {
    return this.#saveAll(new Map([[slug, true]]));
  }

  #saveAll(states: ReadonlyMap<string, boolean>): Promise<void> {
    const write = this.#writing.then(async () => {
      const before = await this.#saved();
      const added = [...states].filter(([slug, on]) => on && !before.includes(slug)).map(([slug]) => slug);
      const after = [...before.filter((slug) => states.get(slug) !== false), ...added];
      if (added.length === 0 && after.length === before.length) return;
      await runCauseEffect(writePreferenceFile(this.#options.path, { version: 1, connected: after }));
    });
    this.#writing = write.catch(() => undefined);
    return write;
  }
}

function appKey(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/gu, "");
}
