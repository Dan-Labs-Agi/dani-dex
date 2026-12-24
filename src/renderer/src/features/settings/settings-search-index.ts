import type { ServerSummary } from "@dani-dex/contracts/ipc";
import type { AppTextKey } from "@dani-dex/i18n";
import { type Settings, Store } from "@dani-dex/ui";
import { CONNECTOR_LISTINGS } from "@dani-dex/ui/features/connectors/connector-catalog";
import type { ConnectorId } from "@dani-dex/ui/features/connectors/connectors";
import { useText } from "@dani-dex/ui/text";
import { createMemo } from "solid-js";
import { useLayout } from "../../layout";
import { usePlatform } from "../../platform";
import { useConnectors } from "../connectors/connectors-context";
import { canManageStorage, serverHasBackgroundProcesses } from "../files/storage-usage";
import { PROVIDER_SEARCH_NAMES } from "../servers/server-capabilities";
import {
  SERVER_NAV_SECTIONS,
  SERVER_SECTION_ROWS,
  SERVER_SECTIONS,
  type ServerSettingsSection,
  serverSectionOffered,
} from "../servers/server-settings-sections";
import { useServers } from "../servers/servers-context";
import type { SettingChoice, SettingOption } from "./setting-choices";
import {
  buildSettingsIndex,
  type OfferWords,
  offeredValue,
  type SettingsSearchEntry,
  searchSettings,
  searchTokens,
} from "./settings-search";
import { navItems, type SettingsTab, settingsRowShown, settingsTabShown } from "./settings-tabs";
import { SETTINGS_TASKS, type SettingsTask } from "./settings-tasks";
import { SERVER_SECTION_WORDS, SETTING_NAMES, SETTING_WORDS, SETTINGS_PAGE_WORDS } from "./settings-words";

type SettingsTarget =
  | { kind: "row"; tab: SettingsTab; anchor: string }
  | { kind: "page"; tab: SettingsTab; anchor?: string }
  | { kind: "section"; section: ServerSettingsSection; anchor: string | undefined }
  | { kind: "task"; task: SettingsTask }
  | { kind: "app"; app: ConnectorId | null };

const ROWS_OF_ONE_PROVIDER: ReadonlySet<AppTextKey> = new Set(["provider.settings.accounts", "provider.account.add"]);

const SERVER_ROW_HELP: Partial<Record<AppTextKey, AppTextKey>> = {
  "settings.busyMessage.title": "settings.busyMessage.description",
  "settings.backgroundProcesses.title": "settings.backgroundProcesses.description",
};

function serverRowOffered(titleKey: AppTextKey, server: ServerSummary): boolean {
  if (titleKey !== "settings.backgroundProcesses.title") return true;
  return (
    serverHasBackgroundProcesses(server) &&
    canManageStorage(server) &&
    (server.kind === "local" || server.state === "online")
  );
}

export interface SettingsHit {
  id: string;
  target: SettingsTarget;
  title: string;
  place: string;
  icon: typeof Settings;
}

export function useSettingsPlaces(shownServer?: () => ServerSummary | undefined) {
  const platform = usePlatform();
  const { activeServer, hostStatus } = useServers();
  const tabShown = (tab: SettingsTab) =>
    settingsTabShown(tab, { platform: platform.appInfo()?.platform, chatWindow: platform.chatWindow !== null });
  const sectionShown = (section: ServerSettingsSection): boolean => {
    const server = (shownServer ?? activeServer)();
    return (
      server !== undefined &&
      serverSectionOffered(section, server, {
        configured: Boolean(hostStatus().configured),
        platform: platform.appInfo()?.platform,
      })
    );
  };
  return {
    tabShown,
    sectionShown,
    taskShown: (task: SettingsTask) => task.rows.length > 0 || task.sections.some(sectionShown),
  };
}

export function useSettingsSearch(
  choices: () => readonly SettingChoice[],
  shownServer?: () => ServerSummary | undefined,
) {
  const { t } = useText();
  const platform = usePlatform();
  const layout = useLayout();
  const connectors = useConnectors();
  const { activeServer } = useServers();
  const settingsServer = shownServer ?? activeServer;
  const { tabShown, sectionShown, taskShown } = useSettingsPlaces(settingsServer);

  function personalEntries(): SettingsSearchEntry<SettingsHit>[] {
    const optionLabels = new Map<string, string>();
    for (const choice of choices()) {
      const id = `${choice.tab}:${choice.anchor}`;
      const labels = choice.options.flatMap((option) =>
        option.turns ? (option.words ?? "") : [option.label, option.words ?? ""],
      );
      optionLabels.set(id, [optionLabels.get(id) ?? "", ...labels].join(" "));
    }
    return navItems
      .filter((item) => tabShown(item.value))
      .flatMap((item): SettingsSearchEntry<SettingsHit>[] => {
        const page = t(item.titleKey);
        const wordsKey = SETTINGS_PAGE_WORDS[item.value];
        const pageWords = `${page} ${wordsKey ? t(wordsKey) : ""}`;
        return [
          ...item.rows
            .filter((row) => settingsRowShown(row, platform.appInfo()?.platform))
            .filter((row) => row.titleKey !== "settings.iconNames.title" || layout.sidebarForm() === "rail")
            .map((row): SettingsSearchEntry<SettingsHit> => {
              const anchor = row.anchor ?? row.titleKey;
              const id = `${item.value}:${anchor}`;
              const wordKeys = [SETTING_WORDS[row.titleKey], SETTING_NAMES[row.titleKey]];
              return {
                item: {
                  id,
                  target: { kind: item.rowsOpenPage ? "page" : "row", tab: item.value, anchor },
                  title: t(row.titleKey),
                  place: page,
                  icon: item.icon,
                },
                title: t(row.titleKey),
                words: [...wordKeys.map((key) => (key ? t(key) : "")), optionLabels.get(id) ?? ""].join(" "),
                page: item.rowsOpenPage ? page : pageWords,
                help: row.descriptionKey ? t(row.descriptionKey) : "",
              };
            }),
          {
            item: {
              id: `page:${item.value}`,
              target: { kind: "page", tab: item.value },
              title: t("settings.home.openPage", { page }),
              place: t(item.group ?? "app.settingsPage.title"),
              icon: item.icon,
            },
            title: page,
            words: wordsKey ? t(wordsKey) : "",
            page: "",
            help: t(item.descriptionKey),
          },
        ];
      });
  }

  function serverEntries(): SettingsSearchEntry<SettingsHit>[] {
    const server = settingsServer();
    if (!server) return [];
    return SERVER_NAV_SECTIONS.filter((item) => sectionShown(item.value)).flatMap((item) => {
      const section = SERVER_SECTIONS[item.value];
      const page = t(section.title);
      const entry = (titleKey: AppTextKey, isRow: boolean, words: string, help: string) => ({
        item: {
          id: `section:${item.value}:${isRow ? titleKey : ""}`,
          target: {
            kind: "section" as const,
            section: item.value,
            anchor: isRow && !ROWS_OF_ONE_PROVIDER.has(titleKey) ? titleKey : undefined,
          },
          title: t(titleKey),
          place: isRow ? t("settings.home.serverPlace", { server: server.name, page }) : server.name,
          icon: item.icon,
        },
        title: t(titleKey),
        words,
        page: isRow ? page : server.name,
        help,
      });
      const names = item.value === "providers" ? PROVIDER_SEARCH_NAMES.join(" ") : "";
      return [
        entry(section.title, false, `${t(SERVER_SECTION_WORDS[item.value])} ${names}`, t(section.description)),
        ...(SERVER_SECTION_ROWS[item.value] ?? [])
          .filter((titleKey) => serverRowOffered(titleKey, server))
          .map((titleKey) => {
            const help = SERVER_ROW_HELP[titleKey];
            return entry(titleKey, true, "", help ? t(help) : "");
          }),
      ];
    });
  }

  function marketplaceEntries(): SettingsSearchEntry<SettingsHit>[] {
    if (!activeServer()) return [];
    const entry = (app: ConnectorId | null, titleKey: AppTextKey, helpKey?: AppTextKey) => ({
      item: {
        id: `app:${app ?? ""}`,
        target: { kind: "app" as const, app },
        title: t(titleKey),
        place: t("marketplace.title"),
        icon: Store,
      },
      title: t(titleKey),
      words: "",
      page: "",
      help: helpKey ? t(helpKey) : "",
    });
    return [
      entry(null, "app.settingsPage.marketplaceApps"),
      ...connectors.active
        .available()
        .map(({ id }) => entry(id, CONNECTOR_LISTINGS[id].title, CONNECTOR_LISTINGS[id].tagline)),
    ];
  }

  function taskEntries(): SettingsSearchEntry<SettingsHit>[] {
    return SETTINGS_TASKS.filter(taskShown).map((task) => ({
      item: {
        id: `task:${task.id}`,
        target: { kind: "task", task },
        title: t(task.titleKey),
        place: task.rows.length > 0 ? t("app.settingsPage.title") : (settingsServer()?.name ?? ""),
        icon: task.icon,
      },
      title: t(task.titleKey),
      words: "",
      page: "",
      help: "",
    }));
  }

  const smallWords = createMemo(() => new Set(searchTokens(t("settings.words.small"))));
  const offerWords = createMemo((): OfferWords => {
    const on = new Set(searchTokens(`${t("settings.words.on")} ${t("settings.home.on")}`));
    const off = new Set(searchTokens(`${t("settings.words.off")} ${t("settings.home.off")}`));
    return { small: new Set([...smallWords(), ...on, ...off]), on, off };
  });
  const index = createMemo(() =>
    buildSettingsIndex([...personalEntries(), ...serverEntries(), ...taskEntries(), ...marketplaceEntries()]),
  );
  const offers = createMemo(() =>
    choices()
      .filter((choice) => choice.known && choice.options.length > 0)
      .map((choice) => {
        const namesKey = SETTING_NAMES[choice.anchor];
        return {
          choice,
          title: choice.title,
          names: namesKey ? t(namesKey) : "",
          options: choice.options,
        };
      }),
  );

  return {
    search: (query: string) => searchSettings(index(), query, smallWords()),
    offer: (query: string): { choice: SettingChoice; option: SettingOption } | null => {
      const found = offeredValue(offers(), query, offerWords());
      const option = found?.row.choice.options[found.option];
      return found && option ? { choice: found.row.choice, option } : null;
    },
  };
}
