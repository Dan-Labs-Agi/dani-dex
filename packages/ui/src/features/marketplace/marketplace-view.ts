import {
  isSkillCategory,
  type MarketplaceAgentDetail,
  type MarketplaceAgentSummary,
  type MarketplaceSkillSort,
  type MarketplaceSkillSummary,
  type McpServerConfig,
  SKILL_CATEGORIES,
  type SkillCategory,
} from "@dani-dex/contracts/ipc";
import type { MarketplaceListingKind } from "@dani-dex/contracts/marketplace-links";
import type { TeamBlueprint } from "@dani-dex/contracts/team-blueprint";
import { errorReference } from "@dani-dex/user-errors";
import { createStore, onCleanup, onSettled, untrack } from "solid-js";
import type { MarketplaceListing } from "./marketplace-listing";
import type { MarketplaceApp, MarketplaceModel } from "./marketplace-model";

export type MarketplaceView =
  | { kind: "browse" }
  | { kind: "team"; blueprint: TeamBlueprint }
  | { kind: "agent"; listing: MarketplaceAgentSummary; detail?: MarketplaceAgentDetail | undefined }
  | { kind: "agentGroup"; category: SkillCategory }
  | { kind: "skill"; listing: MarketplaceSkillSummary }
  | { kind: "app"; id: string; setup?: boolean }
  | { kind: "appGroup"; category: string }
  | { kind: "skillGroup"; group: SkillGroup }
  | { kind: "localSkill"; skillId: string }
  | { kind: "server"; id: string | null };

export type SkillGroup = "yours" | SkillCategory;

export type SkillSource = "verified" | "public";

export type MarketplaceTab = "apps" | "agents" | "teams" | "personas" | "skills";

export const MARKETPLACE_TABS: readonly MarketplaceTab[] = ["apps", "agents", "teams", "personas", "skills"];

export const MARKETPLACE_TAB_LABEL = {
  agents: "marketplace.tab.agents",
  apps: "marketplace.tab.apps",
  personas: "marketplace.tab.personas",
  skills: "marketplace.tab.skills",
  teams: "marketplace.tab.teams",
} as const satisfies Record<MarketplaceTab, string>;

export interface MarketplaceNavigationState {
  stack: MarketplaceView[];
  tab: MarketplaceTab;
  query: string;
  agentSource: SkillSource | null;
  skillSort: MarketplaceSkillSort;
  skillSource: SkillSource | null;
  missingApp: string | null;
  missingListing: MarketplaceListingKind | null;
  appGroup: string | null;
}

export function sourceVerified(source: SkillSource | null): boolean | undefined {
  if (source === null) return undefined;
  return source === "verified";
}

export interface MarketplaceNavigation {
  state: MarketplaceNavigationState;
  set: (change: (draft: MarketplaceNavigationState) => void) => void;
  go: (view: MarketplaceView) => void;
  back: () => void;
  backTo: (index: number) => void;
  show: (tab: MarketplaceTab, view?: MarketplaceView) => void;
  reset: () => void;
}

function initialState(): MarketplaceNavigationState {
  return {
    stack: [{ kind: "browse" }],
    tab: "apps",
    query: "",
    agentSource: null,
    skillSort: "installs",
    skillSource: null,
    missingApp: null,
    missingListing: null,
    appGroup: null,
  };
}

export interface MarketplaceScope {
  model: MarketplaceModel;
  nav: MarketplaceNavigation;
  agents: MarketplaceListing<MarketplaceAgentSummary>;
  skills: MarketplaceListing<MarketplaceSkillSummary>;
}

export function createMarketplaceNavigation(): MarketplaceNavigation {
  const [state, set] = createStore<MarketplaceNavigationState>(initialState());
  return {
    state,
    set,
    go: (view) =>
      set((draft) => {
        draft.stack = [...draft.stack, view];
        draft.missingApp = null;
        draft.missingListing = null;
      }),
    back: () =>
      set((draft) => {
        if (draft.stack.length > 1) draft.stack = draft.stack.slice(0, -1);
      }),
    backTo: (index) =>
      set((draft) => {
        draft.stack = draft.stack.slice(0, Math.max(1, index + 1));
      }),
    show: (tab, view) =>
      set((draft) => {
        draft.tab = tab;
        draft.missingApp = null;
        draft.missingListing = null;
        if (view) draft.stack = [draft.stack[0] ?? { kind: "browse" }, view];
        else draft.stack = draft.stack.slice(0, 1);
      }),
    reset: () => set((draft) => Object.assign(draft, initialState())),
  };
}

export function isMarketplaceTab(value: string): value is MarketplaceTab {
  return MARKETPLACE_TABS.some((tab) => tab === value);
}

export function serverAddress(server: McpServerConfig): string {
  if (server.transport === "stdio") return server.command;
  try {
    const url = new URL(server.url);
    return `${url.origin}${url.pathname}`;
  } catch {
    return "";
  }
}

export function matchesApp(app: MarketplaceApp, query: string): boolean {
  const text = query.trim().toLowerCase();
  return !text || app.name.toLowerCase().includes(text) || app.tagline.toLowerCase().includes(text);
}

export const darkLogos = () => document.documentElement.dataset.daniColorScheme !== "light";

const appKey = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export function listedApps(apps: readonly MarketplaceApp[]): MarketplaceApp[] {
  const composio = apps.filter((app) => app.kind === "composio");
  const offered = new Set(composio.flatMap((app) => [appKey(app.name), appKey(app.slug)]));
  const inUse = new Set(
    apps
      .filter((app) => app.kind === "plugin" && app.status !== "idle" && offered.has(appKey(app.name)))
      .map((app) => appKey(app.name)),
  );
  return [
    ...composio.filter((app) => app.status !== "idle" || !(inUse.has(appKey(app.name)) || inUse.has(appKey(app.slug)))),
    ...apps.filter(
      (app) =>
        app.kind !== "composio" && (app.kind !== "plugin" || app.status !== "idle" || !offered.has(appKey(app.name))),
    ),
  ];
}

export function searchApps(apps: readonly MarketplaceApp[], query: string): MarketplaceApp[] {
  const text = query.trim().toLowerCase();
  const rank = (app: MarketplaceApp) => {
    const name = app.name.toLowerCase();
    if (name === text) return 0;
    if (name.startsWith(text)) return 1;
    return name.includes(text) ? 2 : 3;
  };
  return apps.filter((app) => matchesApp(app, text)).sort((a, b) => rank(a) - rank(b));
}

const COMPOSIO_CATEGORY = {
  automation: "Productivity",
  coding: "Developer tools",
  "data-analytics": "Analytics",
  design: "Images & design",
  documents: "Documents",
  other: "other",
  productivity: "Productivity",
  research: "Web search & research",
} as const satisfies Record<SkillCategory, string>;

export const OWNED_CATEGORY = "yours";

export interface MarketplaceAppGroup {
  category: string;
  apps: MarketplaceApp[];
}

export function appCategories(apps: readonly MarketplaceApp[]): MarketplaceAppGroup[] {
  const shared = apps.some((app) => app.kind === "composio");
  const groups = new Map<string, MarketplaceApp[]>();
  if (!shared) for (const category of SKILL_CATEGORIES) groups.set(category, []);
  for (const app of apps) {
    const own = app.kind === "custom" ? "other" : app.category;
    const category = shared && isSkillCategory(own) ? COMPOSIO_CATEGORY[own] : own;
    const listed = groups.get(category);
    if (listed) listed.push(app);
    else groups.set(category, [app]);
  }
  return [...groups]
    .map(([category, listed]) => ({ category, apps: listed }))
    .filter((group) => group.apps.length > 0)
    .sort((a, b) => Number(a.category === "other") - Number(b.category === "other"));
}

const UPPERCASE_WORDS = /\b(ai|crm|hr|it|ocr|seo|sms|url)\b/gu;

export function composioCategoryLabel(category: string): string {
  if (category === "model context protocol") return "other";
  const label = category.replace(UPPERCASE_WORDS, (word) => word.toUpperCase());
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function ownedApps(apps: readonly MarketplaceApp[]): MarketplaceApp[] {
  return apps
    .filter((app) => app.status === "connected" || app.status === "attention")
    .sort((a, b) => Number(b.status === "attention") - Number(a.status === "attention"));
}

export function appGroups(apps: readonly MarketplaceApp[]): MarketplaceAppGroup[] {
  const owned = ownedApps(apps);
  const others = appCategories(apps.filter((app) => !owned.includes(app)));
  return owned.length > 0 ? [{ category: OWNED_CATEGORY, apps: owned }, ...others] : others;
}

export function createDetail<T>(load: () => Promise<T | undefined>) {
  const [state, setState] = createStore<{
    value: T | undefined;
    status: "loading" | "loaded" | "failed";
    reference: string | null;
  }>({
    value: undefined,
    status: "loading",
    reference: null,
  });
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
  const run = () => {
    setState((draft) => {
      draft.status = "loading";
      draft.reference = null;
    });
    void untrack(load).then(
      (value) => {
        if (!alive) return;
        setState((draft) => {
          draft.value = value;
          draft.status = value ? "loaded" : "failed";
        });
      },
      (error) => {
        if (alive)
          setState((draft) => {
            draft.status = "failed";
            draft.reference = errorReference(error);
          });
      },
    );
  };
  onSettled(() => run());
  return { value: () => state.value, status: () => state.status, reference: () => state.reference, retry: run };
}
