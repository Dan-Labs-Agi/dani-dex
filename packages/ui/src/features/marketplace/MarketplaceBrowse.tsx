import { Button, Heading, Input, Plus, Search, Text } from "@openbot/ui";
import { useText } from "@openbot/ui/text";
import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, createSignal, For, Match, onSettled, Show, Switch, untrack } from "solid-js";
import { observeOnScreen } from "../../on-screen";
import { AgentLibrary, agentFromSource } from "./MarketplaceAgents";
import { AppRow } from "./MarketplaceCards";
import { MarketplaceNoMatchPlush } from "./MarketplaceNoMatchPlush";
import { MissingNotice } from "./MarketplaceParts";
import { PersonaLibrary } from "./MarketplacePersonas";
import { GroupHead, MarketplaceSearch, SkillLibrary } from "./MarketplaceSkills";
import { MarketplaceTeams } from "./MarketplaceTeams";
import { appCategoryLabel } from "./marketplace-listing";
import type { MarketplaceApp } from "./marketplace-model";
import {
  appCategories,
  createDetail,
  listedApps,
  MARKETPLACE_TABS,
  type MarketplaceScope,
  type MarketplaceTab,
  searchApps,
} from "./marketplace-view";

const APP_GROUP_LIMIT = 6;

const NO_MATCH = {
  agents: "marketplace.noMatch.agents",
  apps: "marketplace.noMatch.apps",
  personas: "marketplace.personas.empty",
  skills: "marketplace.noMatch.skills",
  teams: "marketplace.team.empty",
} as const;

const EMPTY = {
  agents: "marketplace.empty.agents",
  apps: "marketplace.empty.apps",
  personas: "marketplace.personas.empty",
  skills: "marketplace.empty.skills",
  teams: "marketplace.team.empty",
} as const;

const SHOW_TAB = {
  agents: "marketplace.noMatch.showAgents",
  apps: "marketplace.noMatch.showApps",
  personas: "marketplace.tab.personas",
  skills: "marketplace.noMatch.showSkills",
  teams: "marketplace.team.show",
} as const;

function NoMatch(props: {
  scope: MarketplaceScope;
  tab: MarketplaceTab;
  counts: () => Record<MarketplaceTab, number>;
  filtered: boolean;
  onClearFilters: () => void;
}) {
  const { t } = useText();
  const nav = () => props.scope.nav;
  const searching = () => nav().state.query.trim() !== "";
  const others = () => MARKETPLACE_TABS.filter((tab) => tab !== props.tab && props.counts()[tab] > 0);
  return (
    <div class="marketplace-empty">
      <MarketplaceNoMatchPlush />
      <Text as="p" variant="body-sm" tone="muted">
        {props.filtered ? t("marketplace.noMatch.filters") : searching() ? t(NO_MATCH[props.tab]) : t(EMPTY[props.tab])}
      </Text>
      <Show when={props.filtered || (searching() && others().length > 0)}>
        <div class="marketplace-empty-actions">
          <Show
            when={props.filtered}
            fallback={
              <For each={others()}>
                {(tab) => (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-cuelume-tap="select"
                    onClick={() =>
                      nav().set((draft) => {
                        draft.tab = tab;
                      })
                    }
                  >
                    {t(SHOW_TAB[tab], { count: props.counts()[tab] })}
                  </Button>
                )}
              </For>
            }
          >
            <Button type="button" variant="outline" size="sm" onClick={props.onClearFilters}>
              {t("marketplace.filter.clear")}
            </Button>
          </Show>
        </div>
      </Show>
    </div>
  );
}

export function createBrowseLists(scope: MarketplaceScope) {
  const { format } = useText();
  const model = () => scope.model;
  const state = () => scope.nav.state;
  const agents = () => scope.agents.items().filter((listing) => agentFromSource(listing, state().agentSource));
  const skills = () => scope.skills.items();
  const teamCatalog = createDetail(() => model().listTeamBlueprints?.() ?? Promise.resolve([]));
  const teams = () => {
    const query = state().query.trim().toLowerCase();
    return (teamCatalog.value() ?? []).filter((team) =>
      [team.name, team.tagline, ...team.tags, ...team.agents.map((agent) => agent.title)].some((text) =>
        text.toLowerCase().includes(query),
      ),
    );
  };
  const listed = createMemo(() => listedApps(model().apps()));
  const apps = createMemo(() => searchApps(listed(), state().query));
  const counts = (): Record<MarketplaceTab, number> => ({
    agents: agents().length,
    apps: apps().length,
    personas: 0,
    skills: skills().length,
    teams: teams().length,
  });
  return {
    agents,
    skills,
    apps,
    teams,
    teamCatalog,
    counts,
    searching: () => state().query.trim() !== "",
    countLabel: (tab: MarketplaceTab) => {
      const more = (tab === "agents" && scope.agents.hasMore()) || (tab === "skills" && scope.skills.hasMore());
      return `${format.number(counts()[tab])}${more ? "+" : ""}`;
    },
  };
}

export type BrowseLists = ReturnType<typeof createBrowseLists>;

function AppRows(props: { scope: MarketplaceScope; apps: readonly MarketplaceApp[] }) {
  return (
    <ul class="marketplace-app-list">
      <For each={props.apps} keyed={(app) => app.id}>
        {(app) => <AppRow scope={props.scope} app={app()} />}
      </For>
    </ul>
  );
}

const APP_PAGE = 60;
const GROUP_PAGE = 10;

function Growing<T>(props: { each: readonly T[]; page: number; children: (shown: () => readonly T[]) => JSX.Element }) {
  const [limit, setLimit] = createSignal(untrack(() => props.page));
  const shown = createMemo(() => props.each.slice(0, limit()));
  const End = () => {
    let end: HTMLDivElement | undefined;
    onSettled(() =>
      end
        ? observeOnScreen(end, (onScreen) => {
            if (onScreen) setLimit((current) => current + props.page);
          })
        : undefined,
    );
    return (
      <div
        ref={(element) => {
          end = element;
        }}
        class="marketplace-app-list-end"
        aria-hidden="true"
      />
    );
  };
  return (
    <>
      {props.children(shown)}
      <For each={props.each.length > limit() ? [limit()] : []}>{() => <End />}</For>
    </>
  );
}

function AppList(props: { scope: MarketplaceScope; lists: BrowseLists }) {
  const { t } = useText();
  const groups = createMemo(() => appCategories(props.lists.apps()));
  const id = (category: string) => `marketplace-apps-${category.replace(/\W+/gu, "-")}`;
  return (
    <Show
      when={props.lists.apps().length > 0}
      fallback={
        <NoMatch
          scope={props.scope}
          tab="apps"
          counts={props.lists.counts}
          filtered={false}
          onClearFilters={() => undefined}
        />
      }
    >
      <Show
        when={props.lists.searching()}
        fallback={
          <Growing each={groups()} page={GROUP_PAGE}>
            {(shown) => (
              <For each={shown()} keyed={(group) => group.category}>
                {(group) => (
                  <section
                    class="marketplace-app-group"
                    aria-labelledby={id(group().category)}
                    data-marketplace-shared={props.scope.nav.state.appGroup === group().category ? "" : undefined}
                  >
                    <GroupHead
                      id={id(group().category)}
                      label={appCategoryLabel(group().category, t)}
                      count={group().apps.length}
                      more={group().apps.length > APP_GROUP_LIMIT}
                      onSeeAll={() => props.scope.nav.go({ kind: "appGroup", category: group().category })}
                    />
                    <AppRows scope={props.scope} apps={group().apps.slice(0, APP_GROUP_LIMIT)} />
                  </section>
                )}
              </For>
            )}
          </Growing>
        }
      >
        <Growing each={props.lists.apps()} page={APP_PAGE}>
          {(shown) => <AppRows scope={props.scope} apps={shown()} />}
        </Growing>
      </Show>
    </Show>
  );
}

export function AppGroupPage(props: { scope: MarketplaceScope; category: string }) {
  const { t } = useText();
  const category = untrack(() => props.category);
  const nav = () => props.scope.nav;
  const label = () => appCategoryLabel(category, t);
  const members = createMemo(
    () => appCategories(listedApps(props.scope.model.apps())).find((group) => group.category === category)?.apps ?? [],
  );
  const apps = () => searchApps(members(), nav().state.query);
  return (
    <div class="marketplace-view marketplace-browse marketplace-skill-group-page" data-marketplace-shared="">
      <header class="marketplace-browse-copy">
        <Heading as="h3" size="lg" class="marketplace-browse-title">
          {label()}
        </Heading>
      </header>
      <div class="marketplace-toolbar marketplace-skill-group-bar">
        <MarketplaceSearch nav={nav()} label={t("marketplace.skills.searchIn", { name: label() })} />
      </div>
      <Show
        when={apps().length > 0}
        fallback={
          <Text as="p" variant="body" tone="muted">
            {t("marketplace.noMatch.apps")}
          </Text>
        }
      >
        <section class="marketplace-skill-group-list" aria-label={label()}>
          <Growing each={apps()} page={APP_PAGE}>
            {(shown) => <AppRows scope={props.scope} apps={shown()} />}
          </Growing>
        </section>
      </Show>
    </div>
  );
}

export function MarketplaceBrowse(props: { scope: MarketplaceScope; lists: BrowseLists }) {
  const { t } = useText();
  const model = () => props.scope.model;
  const nav = () => props.scope.nav;
  const state = () => props.scope.nav.state;

  createEffect(
    () => state().tab,
    (tab) => {
      if (tab === "skills") model().readSkills();
    },
  );

  const clearSkillSource = () =>
    nav().set((draft) => {
      draft.skillSource = null;
    });
  const clearAgentSource = () =>
    nav().set((draft) => {
      draft.agentSource = null;
    });

  return (
    <Switch>
      <Match when={state().tab === "teams"}>
        <MarketplaceTeams scope={props.scope} lists={props.lists} />
      </Match>
      <Match when={state().tab === "personas"}>
        <PersonaLibrary scope={props.scope} />
      </Match>
      <Match when={state().tab === "skills"}>
        <SkillLibrary
          scope={props.scope}
          noMatch={
            <NoMatch
              scope={props.scope}
              tab="skills"
              counts={props.lists.counts}
              filtered={state().skillSource !== null}
              onClearFilters={clearSkillSource}
            />
          }
        />
      </Match>
      <Match when={state().tab === "agents"}>
        <AgentLibrary
          scope={props.scope}
          noMatch={
            <NoMatch
              scope={props.scope}
              tab="agents"
              counts={props.lists.counts}
              filtered={state().agentSource !== null}
              onClearFilters={clearAgentSource}
            />
          }
        />
      </Match>
      <Match when={state().tab === "apps"}>
        <div class="marketplace-view marketplace-browse">
          <header class="marketplace-browse-head">
            <div class="marketplace-browse-copy">
              <Heading as="h3" size="lg" class="marketplace-browse-title">
                {t("marketplace.tab.apps")}
              </Heading>
              <Text as="p" variant="body" tone="muted">
                {t("marketplace.description.apps")}
              </Text>
            </div>
            <div class="marketplace-toolbar">
              <label class="search-field marketplace-search">
                <Search aria-hidden="true" />
                <Input
                  type="search"
                  aria-label={t("marketplace.search.label")}
                  placeholder={t("marketplace.search.placeholder")}
                  value={state().query}
                  onInput={(event) => {
                    const value = event.currentTarget.value;
                    nav().set((draft) => {
                      draft.query = value;
                    });
                  }}
                />
              </label>
              <Show when={model().servers}>
                <Button type="button" size="sm" onClick={() => nav().go({ kind: "server", id: null })}>
                  <Plus aria-hidden="true" />
                  {t("marketplace.app.addCustom")}
                </Button>
              </Show>
            </div>
          </header>
          <div class="marketplace-stack">
            <Show when={state().missingApp}>
              <MissingNotice>{t("marketplace.plugins.missing")}</MissingNotice>
            </Show>
            <Show
              when={
                model().composioState?.() === "loading" && !props.lists.apps().some((app) => app.kind === "composio")
              }
            >
              <Text as="p" variant="body-sm" tone="muted" role="status">
                {t("marketplace.composio.loading")}
              </Text>
            </Show>
            <Show when={model().composioState?.() === "failed"}>
              <div class="marketplace-empty" role="alert">
                <Text as="p" variant="body-sm" tone="muted">
                  {t("marketplace.composio.loadFailed")}
                </Text>
                <Button type="button" variant="outline" size="sm" onClick={() => model().retryComposio?.()}>
                  {t("common.retry")}
                </Button>
              </div>
            </Show>
            <AppList scope={props.scope} lists={props.lists} />
          </div>
        </div>
      </Match>
    </Switch>
  );
}
