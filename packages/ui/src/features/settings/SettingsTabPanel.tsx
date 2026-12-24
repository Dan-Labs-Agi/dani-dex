import { Button, ChevronRight, Tabs } from "@dani-dex/ui";
import { cx } from "@dani-dex/ui/utils";
import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, Show } from "solid-js";
import type { SettingsPageView } from "./SettingsDialogShell";

const SHOWN_ROW = "data-part-row";

export interface SettingsTabPanelProps {
  value: string;
  title: string;
  view: SettingsPageView | undefined;
  class?: string;
  children: JSX.Element;
}

export function settingsPanelShown(view: SettingsPageView | undefined, selected: string, value: string): boolean {
  const parts = view?.parts();
  return parts ? parts.some((part) => part.panel === value) : selected === value;
}

function showRows(panel: HTMLElement, rows: readonly string[]): number {
  const wanted = new Set<Element>();
  for (const row of panel.querySelectorAll<HTMLElement>("[data-settings-row]")) {
    if (rows.includes(row.dataset.settingsRow ?? "")) wanted.add(row.closest(".settings-modal-card > *") ?? row);
  }
  for (const row of panel.querySelectorAll(`[${SHOWN_ROW}]`)) if (!wanted.has(row)) row.removeAttribute(SHOWN_ROW);
  for (const row of wanted) row.setAttribute(SHOWN_ROW, "");
  return wanted.size;
}

export function SettingsTabPanel(props: SettingsTabPanelProps): JSX.Element {
  const [panel, setPanel] = createSignal<HTMLElement | undefined>();
  const position = () => props.view?.parts()?.findIndex((part) => part.panel === props.value) ?? -1;
  const part = () => props.view?.parts()?.[position()];

  createEffect(
    () => ({ element: panel(), rows: part()?.rows, report: props.view?.onRows, value: props.value }),
    ({ element, rows, report, value }) => {
      if (!element || !rows) return;
      const show = () => report?.(value, showRows(element, rows));
      show();
      const observer = new MutationObserver(show);
      observer.observe(element, { childList: true, subtree: true });
      return () => {
        observer.disconnect();
        showRows(element, []);
      };
    },
  );

  return (
    <Tabs.Content
      value={props.value}
      forceMount={part() !== undefined}
      ref={(element: HTMLDivElement) => {
        setPanel(element);
      }}
      class={cx("settings-modal-tab-panel", props.class)}
      data-tab={props.value}
      data-part={part() ? (part()?.rows ? "rows" : "page") : undefined}
      style={{ order: String(Math.max(0, position())) }}
    >
      <Show when={part()}>
        <h3 class="settings-part-heading">
          <Button
            variant="ghost"
            type="button"
            class="settings-part-link"
            onClick={() => props.view?.onOpen(props.value)}
          >
            {props.title}
            <ChevronRight aria-hidden="true" />
          </Button>
        </h3>
      </Show>
      {props.children}
    </Tabs.Content>
  );
}
