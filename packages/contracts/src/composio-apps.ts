import { isBoolean, isDynamicRecord, isNumber, isOneOf, isString } from "./runtime-values";

export const COMPOSIO_PLUGIN_SLUG = "composio";
export const COMPOSIO_MCP_URL = "https://connect.composio.dev/mcp";

export interface ComposioApp {
  slug: string;
  name: string;
  category: string;
  toolCount: number;
}

export interface ComposioAppStatus {
  slug: string;
  name: string;
  connected: boolean;
}

export interface ComposioStatus {
  signedIn: boolean;
  checked: boolean;
  apps: ComposioAppStatus[];
  unknown: string[];
}

export const COMPOSIO_CONNECT_STATES = ["connected", "opened"] as const;
export type ComposioConnectState = (typeof COMPOSIO_CONNECT_STATES)[number];

const SLUG_PATTERN = /^[a-z0-9][a-z0-9_-]{0,99}$/u;
const LOGO_SLUG_PATTERN = /^[a-z0-9_][a-z0-9_-]{0,99}$/u;

export function isComposioSlug(value: unknown): value is string {
  return isString(value) && SLUG_PATTERN.test(value);
}

export function isComposioLogoSlug(value: unknown): value is string {
  return isString(value) && LOGO_SLUG_PATTERN.test(value);
}

export function composioLogoUrl(slug: string, dark: boolean): string {
  return `https://logos.composio.dev/api/${slug}${dark ? "?theme=dark" : ""}`;
}

export function composioAppId(slug: string): string {
  return `composio:${slug}`;
}

export function decodeComposioApps(value: unknown): ComposioApp[] {
  if (!Array.isArray(value)) throw new Error("Invalid Composio app list.");
  return value.flatMap((entry) => {
    if (!isDynamicRecord(entry)) return [];
    const { slug, name, category, toolCount } = entry;
    if (!isComposioSlug(slug) || !isString(name) || !name.trim() || !isNumber(toolCount)) return [];
    if (slug === COMPOSIO_PLUGIN_SLUG || toolCount < 1) return [];
    return [
      {
        slug,
        name: name.trim().slice(0, 120),
        category: isString(category) && category.trim() ? category.trim().toLowerCase().slice(0, 80) : "other",
        toolCount,
      },
    ];
  });
}

export function decodeComposioSlugs(value: unknown): string[] {
  if (!Array.isArray(value)) throw new Error("Invalid Composio connections.");
  return value.filter(isComposioSlug);
}

export function decodeComposioConnectState(value: unknown): ComposioConnectState {
  if (!isOneOf(COMPOSIO_CONNECT_STATES, value)) throw new Error("Invalid Composio connection state.");
  return value;
}

export function decodeComposioStatus(value: unknown): ComposioStatus {
  if (!isDynamicRecord(value) || !isBoolean(value.signedIn) || !isBoolean(value.checked) || !Array.isArray(value.apps))
    throw new Error("Invalid Composio status.");
  const apps = value.apps.flatMap((entry) =>
    isDynamicRecord(entry) && isComposioSlug(entry.slug) && isString(entry.name) && isBoolean(entry.connected)
      ? [{ slug: entry.slug, name: entry.name, connected: entry.connected }]
      : [],
  );
  const unknown = Array.isArray(value.unknown) ? value.unknown.filter(isString) : [];
  return { signedIn: value.signedIn, checked: value.checked, apps, unknown };
}
