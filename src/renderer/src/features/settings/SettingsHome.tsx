import {
  Button,
  ConfirmDialog,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@dani-dex/ui";
import { useText } from "@dani-dex/ui/text";
import { createSignal, For, flush, Show } from "solid-js";
import type { SettingChoice } from "./setting-choices";
import type { SettingsTask } from "./settings-tasks";

export interface SettingsTaskCard {
  task: SettingsTask;
  state: string | null;
}

export interface ChangedSetting extends Pick<SettingChoice, "id" | "title" | "valueLabel" | "defaultLabel" | "reset"> {
  page: string;
}

interface SettingsHomeProps {
  cards: readonly SettingsTaskCard[];
  changed: readonly ChangedSetting[];
  onOpenTask: (task: SettingsTask) => void;
  onOpenSetting: (id: string) => void;
  onResetAll: () => void;
  onOpenAll: () => void;
}

export function SettingsHome(props: SettingsHomeProps) {
  const { t, format } = useText();
  const [confirming, setConfirming] = createSignal(false);
  let allSettings: HTMLButtonElement | undefined;

  function reset(item: ChangedSetting): void {
    item.reset?.();
    flush();
    if (document.activeElement === document.body) allSettings?.focus();
  }

  return (
    <div class="settings-home">
      <ul class="settings-home-tasks" aria-label={t("settings.home.tasks")}>
        <For each={props.cards} keyed={(card) => card.task.id}>
          {(card) => (
            <li>
              <Button
                variant="ghost"
                type="button"
                class="settings-home-task"
                onClick={() => props.onOpenTask(card().task)}
              >
                <TaskIcon task={card().task} />
                <span class="settings-home-task-text">
                  <span class="settings-home-task-title">{t(card().task.titleKey)}</span>
                  <Show when={card().state}>{(state) => <span class="settings-home-task-state">{state()}</span>}</Show>
                </span>
              </Button>
            </li>
          )}
        </For>
      </ul>
      <Show when={props.changed.length > 0}>
        <section class="settings-home-changed" aria-labelledby="settings-home-changed-title">
          <header class="settings-home-changed-header">
            <h2 id="settings-home-changed-title">{t("settings.home.changed")}</h2>
            <Show when={props.changed.length > 1}>
              <Button variant="ghost" size="sm" type="button" onClick={() => setConfirming(true)}>
                {t("settings.home.resetAll")}
              </Button>
            </Show>
          </header>
          <ItemGroup class="settings-home-changed-list">
            <For each={props.changed} keyed={(item) => item.id}>
              {(item) => (
                <Item class="settings-home-changed-row" data-changed-setting={item().id}>
                  <ItemContent>
                    <ItemTitle>
                      <Button
                        variant="ghost"
                        type="button"
                        class="settings-home-changed-name"
                        onClick={() => props.onOpenSetting(item().id)}
                      >
                        {item().title}
                      </Button>
                    </ItemTitle>
                    <ItemDescription>
                      {t("settings.home.defaultIs", { page: item().page, value: item().defaultLabel })}
                    </ItemDescription>
                  </ItemContent>
                  <ItemActions>
                    <span class="settings-home-changed-value">{item().valueLabel}</span>
                    <Show when={item().reset}>
                      <Button
                        variant="outline"
                        size="sm"
                        type="button"
                        aria-label={t("settings.home.resetOne", { name: item().title, value: item().defaultLabel })}
                        onClick={() => reset(item())}
                      >
                        {t("settings.home.reset")}
                      </Button>
                    </Show>
                  </ItemActions>
                </Item>
              )}
            </For>
          </ItemGroup>
        </section>
      </Show>
      <Button
        ref={(element: HTMLButtonElement) => {
          allSettings = element;
        }}
        variant="outline"
        type="button"
        class="settings-home-all"
        onClick={() => props.onOpenAll()}
      >
        {t("settings.home.all")}
      </Button>
      <ConfirmDialog
        open={confirming()}
        tone="default"
        title={t("settings.home.resetAllTitle")}
        description={t("settings.home.resetAllText", {
          count: props.changed.length,
          names: format.list(props.changed.map((item) => item.title)),
        })}
        confirmLabel={t("settings.home.resetAll")}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          props.onResetAll();
          flush();
          allSettings?.focus();
        }}
      />
    </div>
  );
}

function TaskIcon(props: { task: SettingsTask }) {
  const Icon = props.task.icon;
  return <Icon aria-hidden="true" />;
}
