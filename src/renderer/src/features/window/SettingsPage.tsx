import { agentProviderDescriptor, isStandaloneBlockedProvider, type ServerSummary } from "@dani-dex/contracts/ipc";
import { ArrowLeft, Button, CornerDownLeft } from "@dani-dex/ui";
import { waitForSettingRow } from "@dani-dex/ui/features/conversation/agent-setting-links";
import type { SettingsPagePlacement, SettingsPageView } from "@dani-dex/ui/features/settings/SettingsDialogShell";
import { useText } from "@dani-dex/ui/text";
import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, createSignal, For, flush, onCleanup, onSettled, Show, untrack } from "solid-js";
import { ServerSettingsModal, SettingsModal } from "../../lazy-views";
import { useAgents } from "../agents/agents-context";
import { useServerSettings } from "../servers/server-settings";
import { SERVER_NAV_SECTIONS, SERVER_SECTIONS, type ServerSettingsSection } from "../servers/server-settings-sections";
import { useServers } from "../servers/servers-context";
import { PreferencesLoadAlert } from "../settings/PreferencesLoadAlert";
import { SettingsHome, type SettingsTaskCard } from "../settings/SettingsHome";
import { useSettingChoices } from "../settings/setting-choices";
import { useSettings } from "../settings/settings-context";
import { type SettingsHit, useSettingsPlaces, useSettingsSearch } from "../settings/settings-search-index";
import { navItem, navItems, type SettingsTab } from "../settings/settings-tabs";
import { SETTINGS_TASKS, type SettingsTask, settingsTask } from "../settings/settings-tasks";
import { usePresence } from "../team/team-context";
import { PersonalSettingsList, ServerSettingsLabel, ServerSettingsList } from "./SettingsColumnLists";
import { ServerSettingsPageTitle, SettingsPageFrame, SettingsSearchField } from "./SettingsPageFrame";
import { type SettingsKind, type SettingsView, useWindowPage } from "./window-page-context";

const ROW_LIMIT = 14;
const LINK_LIMIT = 6;
const SEARCH_PAUSE_MS = 120;

type NextView = Omit<SettingsView, "from" | "listTop">;

function clearMarks(root: HTMLElement): void {
  for (const marked of root.querySelectorAll("[data-search-match]")) marked.removeAttribute("data-search-match");
}

function markRow(root: HTMLElement, panel: string, anchor: string): boolean {
  const selector: string = `.settings-modal-tab-panel[data-tab="${panel}"] [data-settings-row="${anchor}"]`;
  const found = root.querySelector(selector);
  const target = found?.closest(".settings-modal-card > *") ?? found;
  if (!(target instanceof HTMLElement)) return false;
  clearMarks(root);
  target.setAttribute("data-search-match", "");
  target.scrollIntoView({ block: "center" });
  target.querySelector<HTMLElement>("button, input, select, [tabindex]")?.focus({ preventScroll: true });
  return true;
}

function useSettingsNavigation(kind: SettingsKind, query: () => string) {
  const windowPage = useWindowPage();
  const { serverSettingsTargetId } = useServerSettings();
  const [content, setContent] = createSignal<HTMLElement | undefined>();
  const first: SettingsView = { place: kind, kind: kind === "personal" ? "home" : "all" };
  const view = createMemo(() => {
    const current = windowPage.settingsView();
    return current.place === kind ? current : first;
  });
  let backButton: HTMLButtonElement | undefined;
  let searchField: HTMLDivElement | undefined;
  const list = () => searchField?.parentElement?.querySelector<HTMLElement>(".settings-page-groups") ?? null;

  const go = (next: NextView) => {
    const current = untrack(view);
    const words = untrack(query);
    const sideways = current.kind === "page" && next.kind === "page" && !words.trim();
    const serverId = kind === "server" ? untrack(serverSettingsTargetId) : null;
    windowPage.showSettingsView({
      ...next,
      listTop: list()?.scrollTop,
      from: sideways ? current.from : { ...current, query: words, serverId },
    });
  };
  const back = () => windowPage.showSettingsView(untrack(view).from ?? { place: "personal", kind: "home" });
  const focusSearch = () => searchField?.querySelector("input")?.focus();

  function showChosenGroup(root: HTMLElement, shown: SettingsView, focus: boolean): boolean {
    const groups = root.querySelector<HTMLElement>(".settings-page-sections");
    const panel = shown.tab ?? shown.section;
    const chosen =
      groups?.querySelector<HTMLElement>(`[data-key="${panel}"]`) ??
      groups?.querySelector<HTMLElement>("[data-selected]");
    if (!chosen) return false;
    if (shown.listTop !== undefined) root.scrollTop = shown.listTop;
    chosen.scrollIntoView({ block: "nearest" });
    const active = document.activeElement;
    if (focus && (active === document.body || active === backButton)) chosen.focus({ preventScroll: true });
    return true;
  }

  createEffect(
    () => ({ shown: view(), root: content() }),
    ({ shown, root }) => {
      if (!root) return;
      clearMarks(root);
      const groups = list();
      const panel = shown.tab ?? shown.section;
      const row = shown.row;
      if (panel && row) {
        const reveal = () => {
          if (!markRow(root, panel, row)) return false;
          if (groups) showChosenGroup(groups, shown, false);
          return true;
        };
        if (reveal()) return;
        backButton?.focus();
        return waitForSettingRow(root, reveal);
      }
      if (shown.kind === "home" || shown.query) {
        focusSearch();
        return;
      }
      if (groups?.contains(document.activeElement)) return;
      backButton?.focus();
      if (!groups || shown.kind === "task" || showChosenGroup(groups, shown, true)) return;
      return waitForSettingRow(groups, () => showChosenGroup(groups, shown, true));
    },
  );

  const focusOnSlash = (event: KeyboardEvent) => {
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (event.key !== "/" || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (target?.closest("input, textarea, select, [contenteditable], [role=dialog], [role=alertdialog]")) return;
    event.preventDefault();
    focusSearch();
  };
  document.addEventListener("keydown", focusOnSlash);
  onCleanup(() => document.removeEventListener("keydown", focusOnSlash));

  return {
    view,
    go,
    back,
    content,
    setContent,
    focusSearch,
    setBackButton: (element: HTMLButtonElement) => (backButton = element),
    setSearchField: (element: HTMLDivElement) => (searchField = element),
  };
}

function SettingsBar(props: {
  back: (() => void) | null;
  onBackButton: (element: HTMLButtonElement) => void;
  onField: (element: HTMLDivElement) => void;
  children: JSX.Element;
}) {
  const { t } = useText();
  return (
    <div class="settings-page-bar" ref={(element) => props.onField(element)}>
      <Show when={props.back}>
        {(back) => (
          <Button
            ref={(element: HTMLButtonElement) => {
              props.onBackButton(element);
            }}
            variant="ghost"
            size="icon-lg"
            type="button"
            class="settings-page-back"
            aria-label={t("settings.home.backTo")}
            onClick={() => back()()}
          >
            <ArrowLeft aria-hidden="true" />
          </Button>
        )}
      </Show>
      {props.children}
    </div>
  );
}

function SettingsLinks(props: {
  title?: string | undefined;
  first?: boolean;
  hits: readonly SettingsHit[];
  onOpen: (hit: SettingsHit) => void;
}) {
  return (
    <section class="settings-page-links" data-first={props.first ? "" : undefined} aria-label={props.title}>
      <Show when={props.title}>{(title) => <h3 class="settings-page-links-title">{title()}</h3>}</Show>
      <ul class="settings-page-results">
        <For each={props.hits} keyed={(hit) => hit.id}>
          {(hit) => {
            const Icon = untrack(hit).icon;
            return (
              <li>
                <Button variant="ghost" type="button" class="settings-page-result" onClick={() => props.onOpen(hit())}>
                  <span class="settings-page-result-section">
                    <Icon aria-hidden="true" />
                    {hit().place}
                  </span>
                  <span class="settings-page-result-title">{hit().title}</span>
                </Button>
              </li>
            );
          }}
        </For>
      </ul>
    </section>
  );
}

function usePausedText(query: () => string) {
  const [paused, setPaused] = createSignal(untrack(query).trim());
  createEffect(query, (text) => {
    const next = text.trim();
    const timer = window.setTimeout(() => setPaused(next), next ? SEARCH_PAUSE_MS : 0);
    return () => window.clearTimeout(timer);
  });
  return [paused, setPaused] as const;
}

function NothingFound(props: { query: string; onOpenAll: () => void }) {
  const { t } = useText();
  return (
    <div class="settings-page-nothing">
      <p>{t("settings.home.nothing", { query: props.query })}</p>
      <Button variant="outline" type="button" onClick={() => props.onOpenAll()}>
        {t("settings.home.all")}
      </Button>
    </div>
  );
}

function useTaskCards(choices: ReturnType<typeof useSettingChoices>["choices"]) {
  const { t, format } = useText();
  const settings = useSettings();
  const { activeServer } = useServers();
  const { agentStatus, modelOptions } = useAgents();
  const { teamPresence } = usePresence();
  const { taskShown } = useSettingsPlaces();
  const labelOf = (id: string) => choices().find((choice) => choice.known && choice.id === id)?.valueLabel;

  function modelState(): string | null {
    const providers = agentStatus().providers;
    if (!providers || providers.some((provider) => provider.state === "checking")) return null;
    const names = providers
      .filter(
        (provider) =>
          !isStandaloneBlockedProvider(provider.id) &&
          provider.state === "available" &&
          !provider.off &&
          modelOptions().some((model) => model.provider === provider.id && model.listing !== "kept"),
      )
      .map((provider) => provider.displayName ?? agentProviderDescriptor(provider.id).displayName);
    if (names.length === 0) return t("settings.task.models.none");
    return names.length > 2
      ? t("settings.task.models.count", { count: names.length })
      : t("settings.task.models.connected", { names: format.list(names) });
  }

  function state(task: SettingsTask): string | null {
    const server = activeServer();
    switch (task.id) {
      case "looks": {
        const theme = labelOf("appearance:settings.appearance.theme.title");
        const size = labelOf("appearance:settings.interfaceSize.title");
        const language = labelOf("appearance:settings.language.title");
        return theme && size && language ? t("settings.task.looks.now", { theme, size, language }) : null;
      }
      case "quiet": {
        const sound = labelOf("notifications:settings.taskSound.title");
        if (!sound || !settings.preferencesLoaded()) return null;
        return settings.generalSettings().desktopNotifications
          ? t("settings.task.quiet.on", { sound })
          : t("settings.task.quiet.off", { sound });
      }
      case "models":
        return modelState();
      case "control":
        if (server?.kind === "local" || server?.role === "owner") return t("settings.task.control.owner");
        if (server?.role === "admin") return t("settings.task.control.admin");
        return server?.role === "member" ? t("settings.task.control.member") : null;
      case "data":
        if (!server) return null;
        return server.kind === "local"
          ? t("settings.task.data.computer")
          : t("settings.task.data.server", { server: server.name });
      case "people": {
        const count = teamPresence().members.length;
        return count > 0 ? t("settings.task.people.count", { count }) : null;
      }
    }
  }

  return (): SettingsTaskCard[] => SETTINGS_TASKS.filter(taskShown).map((task) => ({ task, state: state(task) }));
}

function useOpenHit(go: (view: NextView) => void) {
  const settings = useSettings();
  return ({ target }: SettingsHit) => {
    if (target.kind === "app") {
      settings.setPendingPluginConnect(false);
      settings.setPendingPluginSlug(target.app);
      settings.setSkillsMarketplaceOpen(true);
    } else if (target.kind === "task") {
      go({ place: target.task.rows.length > 0 ? "personal" : "server", kind: "task", task: target.task.id });
    } else if (target.kind === "section") {
      go({ place: "server", kind: "page", section: target.section, row: target.anchor });
    } else {
      go({
        place: "personal",
        kind: "page",
        tab: target.tab,
        row: target.kind === "row" ? target.anchor : undefined,
      });
    }
  };
}

function useMoreHits(server: () => ServerSummary | undefined) {
  const { t } = useText();
  const { tabShown, sectionShown } = useSettingsPlaces(server);
  const tabHit = (tab: SettingsTab): SettingsHit => {
    const item = navItem(tab);
    return {
      id: `page:${tab}`,
      target: { kind: "page", tab },
      title: t(item.titleKey),
      place: t(item.group ?? "app.settingsPage.title"),
      icon: item.icon,
    };
  };
  const sectionHits = (sections: readonly ServerSettingsSection[]): SettingsHit[] =>
    SERVER_NAV_SECTIONS.filter((item) => sections.includes(item.value) && sectionShown(item.value)).map((item) => ({
      id: `section:${item.value}`,
      target: { kind: "section", section: item.value, anchor: undefined },
      title: t(SERVER_SECTIONS[item.value].title),
      place: server()?.name ?? "",
      icon: item.icon,
    }));
  return {
    tabHit,
    moreHits: (task: SettingsTask): SettingsHit[] => [
      ...task.moreTabs.filter(tabShown).map(tabHit),
      ...sectionHits(task.moreSections),
    ],
  };
}

export function SettingsPage(props: { kind: SettingsKind }) {
  onSettled(() => {
    void SettingsModal.preload();
    void ServerSettingsModal.preload();
  });
  return (
    <Show when={props.kind === "personal"} fallback={<ServerPage />}>
      <PersonalPage />
    </Show>
  );
}

function PersonalPage() {
  const { t } = useText();
  const windowPage = useWindowPage();
  const settings = useSettings();
  const { activeServer } = useServers();
  const { tabShown } = useSettingsPlaces();
  const [query, setQuery] = createSignal(untrack(windowPage.settingsView).query ?? "");
  const [searched, setSearched] = usePausedText(query);
  const [rowLimit, setRowLimit] = createSignal(ROW_LIMIT);
  const [rowCounts, setRowCounts] = createSignal<Readonly<Record<string, number>>>({});
  const [done, setDone] = createSignal<{ query: string; name: string; value: string; undo: () => void } | null>(null);
  const navigation = useSettingsNavigation("personal", query);
  const { view, go, back } = navigation;
  const { choices, changed, resetAll } = useSettingChoices();
  const finder = useSettingsSearch(choices);
  const cards = useTaskCards(choices);
  const openHit = useOpenHit(go);
  const { moreHits, tabHit } = useMoreHits(activeServer);

  createEffect(windowPage.settingsView, (shown) => {
    setQuery(shown.query ?? "");
    setDone(null);
  });
  createEffect(searched, () => {
    setRowLimit(ROW_LIMIT);
  });

  const searching = () => query().trim() !== "";
  const mode = () => (searching() ? "search" : view().kind);
  const task = () => {
    const id = view().task;
    return !searching() && view().kind === "task" && id ? settingsTask(id) : null;
  };
  const hits = createMemo(() => finder.search(searched()));
  const rowHits = createMemo(() =>
    hits().items.flatMap((hit) => (hit.target.kind === "row" ? [{ hit, target: hit.target }] : [])),
  );
  const linkHits = createMemo(() =>
    hits()
      .items.filter((hit) => hit.target.kind !== "row")
      .slice(0, LINK_LIMIT),
  );
  const offer = createMemo(() => (searching() ? finder.offer(query()) : null));
  const lastDone = () => (done()?.query === query().trim() ? done() : null);

  const parts = createMemo(() => {
    if (searching()) {
      const panels = new Map<string, string[]>();
      for (const { target } of rowHits().slice(0, rowLimit()))
        panels.set(target.tab, [...(panels.get(target.tab) ?? []), target.anchor]);
      return [...panels].map(([panel, rows]) => ({ panel, rows }));
    }
    if (view().kind === "home") return [];
    const shown = task();
    return shown
      ? shown.rows.filter(({ tab }) => tabShown(tab)).map(({ tab, anchors }) => ({ panel: tab, rows: anchors }))
      : null;
  });
  const shownRows = () => (parts() ?? []).reduce((sum, part) => sum + (rowCounts()[part.panel] ?? 0), 0);
  const nothing = () => searched() !== "" && hits().items.length === 0;
  const links = createMemo(() => {
    if (!searching()) return [];
    const absent = navItems.filter(
      ({ value }) =>
        parts()?.some((part) => part.panel === value) &&
        rowCounts()[value] === 0 &&
        !linkHits().some((hit) => hit.target.kind === "page" && hit.target.tab === value),
    );
    return [...linkHits(), ...absent.map(({ value }) => tabHit(value))];
  });
  const resultStatus = () => {
    if (!searching() || searched() === "") return "";
    const count = shownRows() + links().length;
    return count > 0 ? t("app.settingsPage.resultCount", { count }) : t("app.settingsPage.noResults");
  };

  function clearSearch(): void {
    setQuery("");
    navigation.focusSearch();
  }

  function openTab(tab: string): void {
    const item = navItems.find((entry) => entry.value === tab);
    if (item) go({ place: "personal", kind: "page", tab: item.value });
  }

  function acceptOffer(): void {
    const found = offer();
    if (!found) return;
    const { choice } = found;
    found.option.set();
    setDone({ query: query().trim(), name: choice.title, value: found.option.label, undo: choice.restore });
    navigation.focusSearch();
  }

  function openFirst(): void {
    if (offer()) {
      acceptOffer();
      return;
    }
    setSearched(query().trim());
    flush();
    const first = hits().items[0];
    if (!first) return;
    const root = navigation.content();
    if (first.target.kind === "row" && root && markRow(root, first.target.tab, first.target.anchor)) return;
    openHit(first);
  }

  const pageView: SettingsPageView = {
    key: () => `${mode()}:${view().tab ?? ""}:${view().task ?? ""}:${searching() ? searched() : ""}`,
    title: () => {
      if (searching()) {
        const words = hits().corrected;
        return words ? t("settings.home.resultsFor", { words }) : t("settings.home.results");
      }
      const shown = task();
      return shown ? t(shown.titleKey) : null;
    },
    description: () => {
      const shown = task();
      if (shown) return t(shown.descriptionKey);
      return searching() ? resultStatus() : null;
    },
    parts,
    onOpen: openTab,
    onRows: (panel, count) => {
      if (untrack(rowCounts)[panel] !== count) setRowCounts((counts) => ({ ...counts, [panel]: count }));
    },
    more: () => (
      <Show
        when={searching()}
        fallback={
          <Show when={task()}>
            {(shown) => <SettingsLinks title={t("settings.home.more")} hits={moreHits(shown())} onOpen={openHit} />}
          </Show>
        }
      >
        <Show when={links().length > 0}>
          <SettingsLinks first={hits().items[0]?.target.kind !== "row"} hits={links()} onOpen={openHit} />
        </Show>
        <Show when={rowHits().length > rowLimit()}>
          <Button
            variant="outline"
            type="button"
            class="settings-page-more"
            onClick={() => setRowLimit(rowHits().length)}
          >
            {t("settings.home.showMore", { count: rowHits().length - rowLimit() })}
          </Button>
        </Show>
        <Show when={nothing()}>
          <NothingFound query={searched()} onOpenAll={() => go({ place: "personal", kind: "all" })} />
        </Show>
      </Show>
    ),
  };

  return (
    <SettingsPageFrame
      view={mode()}
      heading={
        <h1 class="settings-page-title" tabindex={-1}>
          {t("app.settingsPage.title")}
        </h1>
      }
      footer={
        <Show when={activeServer()}>
          {(server) => (
            <>
              <ServerSettingsLabel server={server()} />
              <ServerSettingsList onOpen={(section) => go({ place: "server", kind: "page", section })} />
            </>
          )}
        </Show>
      }
      main={
        <>
          <Show when={mode() !== "page" && mode() !== "all"}>
            <PreferencesLoadAlert failed={settings.preferencesLoadFailed()} onRetry={settings.reloadPreferences} />
          </Show>
          <Show when={searching()}>
            <Show
              when={offer()}
              fallback={
                <Show when={lastDone()}>
                  {(change) => (
                    <div class="settings-page-offer" role="status">
                      <span>{t("settings.home.done", { name: change().name, value: change().value })}</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        type="button"
                        onClick={() => {
                          change().undo();
                          setDone(null);
                          navigation.focusSearch();
                        }}
                      >
                        {t("settings.home.undo")}
                      </Button>
                    </div>
                  )}
                </Show>
              }
            >
              {(found) => (
                <Button variant="ghost" type="button" class="settings-page-offer" onClick={acceptOffer}>
                  <CornerDownLeft aria-hidden="true" />
                  <span>{t("settings.home.offer", { name: found().choice.title, value: found().option.label })}</span>
                  <kbd>{t("settings.home.offerKey")}</kbd>
                </Button>
              )}
            </Show>
          </Show>
          <Show when={mode() === "home"}>
            <SettingsHome
              cards={cards()}
              changed={changed().map((choice) => ({ ...choice, page: t(navItem(choice.tab).titleKey) }))}
              onOpenTask={(shown) =>
                go({ place: shown.rows.length > 0 ? "personal" : "server", kind: "task", task: shown.id })
              }
              onOpenSetting={(id) => {
                const choice = choices().find((item) => item.id === id);
                if (choice) go({ place: "personal", kind: "page", tab: choice.tab, row: choice.anchor });
              }}
              onResetAll={() => resetAll(untrack(changed))}
              onOpenAll={() => go({ place: "personal", kind: "all" })}
            />
          </Show>
        </>
      }
      onMounts={(mounts) => {
        navigation.setContent(mounts?.content);
        windowPage.setSettingsMounts(withView(mounts, pageView));
      }}
      onEscape={() => {
        if (query()) setQuery("");
        else windowPage.showAgents();
      }}
      onClose={windowPage.showAgents}
    >
      <SettingsBar
        back={searching() ? clearSearch : view().kind === "home" ? null : back}
        onBackButton={navigation.setBackButton}
        onField={navigation.setSearchField}
      >
        <SettingsSearchField value={query()} onInput={setQuery} onEnter={openFirst} />
      </SettingsBar>
      <span class="sr-only" role="status">
        {resultStatus()}
      </span>
      <Show when={mode() === "all"}>
        <h2 class="settings-page-heading">{t("settings.home.all")}</h2>
      </Show>
    </SettingsPageFrame>
  );
}

function withView(mounts: SettingsPagePlacement | undefined, view: SettingsPageView) {
  return mounts ? { ...mounts, view } : undefined;
}

function ServerPage() {
  const { t } = useText();
  const windowPage = useWindowPage();
  const serverSettings = useServerSettings();
  const { sectionShown } = useSettingsPlaces(serverSettings.serverSettingsTarget);
  const [query, setQuery] = createSignal(untrack(windowPage.settingsView).query ?? "");
  const [searched, setSearched] = usePausedText(query);
  const navigation = useSettingsNavigation("server", query);
  const { view, go, back } = navigation;
  const { choices } = useSettingChoices();
  const finder = useSettingsSearch(choices, serverSettings.serverSettingsTarget);
  const openHit = useOpenHit(go);
  const { moreHits } = useMoreHits(serverSettings.serverSettingsTarget);
  createEffect(windowPage.settingsView, (shown) => {
    setQuery(shown.query ?? "");
  });

  const searching = () => query().trim() !== "";
  const mode = () => (searching() ? "search" : view().kind);
  const task = () => {
    const id = view().task;
    return mode() === "task" && id ? settingsTask(id) : null;
  };
  const found = createMemo(() => finder.search(searched()));
  const hits = () => found().items.slice(0, ROW_LIMIT);
  const resultStatus = () => {
    if (!searching() || searched() === "") return "";
    const count = hits().length;
    return count > 0 ? t("app.settingsPage.resultCount", { count }) : t("app.settingsPage.noResults");
  };
  const parts = createMemo(() => {
    if (searching()) return [];
    return (
      task()
        ?.sections.filter(sectionShown)
        .map((panel) => ({ panel, rows: null })) ?? null
    );
  });
  const pageView: SettingsPageView = {
    key: () => `${mode()}:${view().section ?? ""}:${view().task ?? ""}:${searching() ? searched() : ""}`,
    title: () => {
      if (searching()) {
        const words = found().corrected;
        return words ? t("settings.home.resultsFor", { words }) : t("settings.home.results");
      }
      const shown = task();
      return shown ? t(shown.titleKey) : null;
    },
    description: () => {
      if (searching()) return resultStatus();
      const shown = task();
      return shown ? t(shown.descriptionKey) : null;
    },
    parts,
    onOpen: (section) => {
      const item = SERVER_NAV_SECTIONS.find((entry) => entry.value === section);
      if (item) go({ place: "server", kind: "page", section: item.value });
    },
    onRows: () => undefined,
    more: () => (
      <Show
        when={searching()}
        fallback={
          <Show when={task()}>
            {(shown) => <SettingsLinks title={t("settings.home.more")} hits={moreHits(shown())} onOpen={openHit} />}
          </Show>
        }
      >
        <Show when={hits().length > 0}>
          <SettingsLinks first hits={hits()} onOpen={openHit} />
        </Show>
        <Show when={searched() !== "" && hits().length === 0}>
          <NothingFound query={searched()} onOpenAll={() => go({ place: "personal", kind: "all" })} />
        </Show>
      </Show>
    ),
  };

  function clearSearch(): void {
    setQuery("");
    navigation.focusSearch();
  }

  function openFirst(): void {
    setSearched(query().trim());
    flush();
    const first = hits()[0];
    if (first) openHit(first);
  }

  return (
    <SettingsPageFrame
      view={mode()}
      heading={
        <Show when={serverSettings.serverSettingsTarget()}>
          {(server) => <ServerSettingsPageTitle server={server()} />}
        </Show>
      }
      before={
        <>
          <PersonalSettingsList onOpen={(tab) => go({ place: "personal", kind: "page", tab })} />
          <Show when={serverSettings.serverSettingsTarget()}>
            {(server) => <ServerSettingsLabel server={server()} />}
          </Show>
        </>
      }
      onMounts={(mounts) => {
        navigation.setContent(mounts?.content);
        windowPage.setSettingsMounts(withView(mounts, pageView));
      }}
      onEscape={() => {
        if (query()) setQuery("");
        else windowPage.showAgents();
      }}
      onClose={windowPage.showAgents}
    >
      <SettingsBar
        back={searching() ? clearSearch : back}
        onBackButton={navigation.setBackButton}
        onField={navigation.setSearchField}
      >
        <SettingsSearchField value={query()} onInput={setQuery} onEnter={openFirst} />
      </SettingsBar>
      <span class="sr-only" role="status">
        {resultStatus()}
      </span>
    </SettingsPageFrame>
  );
}
