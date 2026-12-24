import type { ServerSummary } from "@dani-dex/contracts/ipc";
import { Button, type Settings } from "@dani-dex/ui";
import { SettingsNavGroupLabel } from "@dani-dex/ui/features/settings/SettingsDialogShell";
import { useText } from "@dani-dex/ui/text";
import { For, Show, untrack } from "solid-js";
import { SERVER_NAV_SECTIONS, SERVER_SECTIONS, type ServerSettingsSection } from "../servers/server-settings-sections";
import { useSettingsPlaces } from "../settings/settings-search-index";
import { navItems, type SettingsTab } from "../settings/settings-tabs";

interface ColumnItem {
  id: string;
  title: string;
  icon: typeof Settings;
  group: string | undefined;
  open: () => void;
}

function nextButton(key: string, buttons: readonly HTMLElement[], focused: number): HTMLElement | undefined {
  if (key === "ArrowDown") return buttons[(focused + 1) % buttons.length];
  if (key === "ArrowUp") return buttons.at(focused - 1);
  if (key === "Home") return buttons[0];
  return key === "End" ? buttons.at(-1) : undefined;
}

function SettingsColumnList(props: { label: string; items: readonly ColumnItem[] }) {
  let list!: HTMLDivElement;
  const moveFocus = (event: KeyboardEvent) => {
    if (!(event.target instanceof HTMLElement)) return;
    const buttons = [...list.querySelectorAll<HTMLElement>("button")];
    const next = nextButton(event.key, buttons, buttons.indexOf(event.target));
    if (!next) return;
    event.preventDefault();
    next.focus();
  };
  return (
    <div
      ref={list}
      class="settings-modal-nav"
      role="toolbar"
      aria-orientation="vertical"
      aria-label={props.label}
      onKeyDown={moveFocus}
    >
      <For each={props.items} keyed={(item) => item.id}>
        {(item, index) => {
          const Icon = untrack(item).icon;
          return (
            <>
              <Show when={item().group !== props.items[index() - 1]?.group && item().group}>
                {(group) => <SettingsNavGroupLabel label={group()} />}
              </Show>
              <Button
                variant="ghost"
                type="button"
                class="settings-modal-nav-item"
                tabindex={index() === 0 ? 0 : -1}
                onClick={() => item().open()}
              >
                <Icon aria-hidden="true" />
                <span>{item().title}</span>
              </Button>
            </>
          );
        }}
      </For>
    </div>
  );
}

export function PersonalSettingsList(props: { onOpen: (tab: SettingsTab) => void }) {
  const { t } = useText();
  const { tabShown } = useSettingsPlaces();
  const items = () =>
    navItems
      .filter((item) => tabShown(item.value))
      .map((item) => ({
        id: item.value,
        title: t(item.titleKey),
        icon: item.icon,
        group: item.group && t(item.group),
        open: () => props.onOpen(item.value),
      }));
  return <SettingsColumnList label={t("settings.sections.label")} items={items()} />;
}

export function ServerSettingsLabel(props: { server: ServerSummary }) {
  const { t } = useText();
  return <SettingsNavGroupLabel label={t("settings.home.onServer", { server: props.server.name })} />;
}

export function ServerSettingsList(props: { onOpen: (section: ServerSettingsSection) => void }) {
  const { t } = useText();
  const { sectionShown } = useSettingsPlaces();
  const items = () =>
    SERVER_NAV_SECTIONS.filter((item) => sectionShown(item.value)).map((item) => ({
      id: item.value,
      title: t(SERVER_SECTIONS[item.value].title),
      icon: item.icon,
      group: item.group && t(item.group),
      open: () => props.onOpen(item.value),
    }));
  return <SettingsColumnList label={t("server.settings.sections")} items={items()} />;
}
