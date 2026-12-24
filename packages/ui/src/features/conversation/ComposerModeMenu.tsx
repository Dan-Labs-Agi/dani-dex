import type { AgentMode } from "@dani-dex/contracts/ipc";
import type { AppTextKey } from "@dani-dex/i18n";
import {
  Check,
  ChevronDown,
  ClipboardList,
  ConfirmDialog,
  DropdownMenu,
  Hand,
  LockOpen,
  ShieldHalf,
  toast,
} from "@dani-dex/ui";
import { useText } from "@dani-dex/ui/text";
import { Dynamic } from "@solidjs/web";
import { createSignal, For, Show } from "solid-js";

export interface ComposerModeMenuProps {
  mode: AgentMode;
  modes: readonly AgentMode[];
  asksWhenTold: boolean;
  onChange: (mode: AgentMode) => Promise<void>;
}

const MODE_ORDER = ["ask", "auto", "plan", "bypass"] as const satisfies readonly AgentMode[];

const MODE_VIEW = {
  plan: { icon: ClipboardList, label: "composer.mode.plan", detail: "composer.mode.planDetail" },
  ask: { icon: Hand, label: "composer.mode.ask", detail: "composer.mode.askDetail" },
  auto: { icon: ShieldHalf, label: "composer.mode.auto", detail: "composer.mode.autoDetail" },
  yolo: { icon: ShieldHalf, label: "composer.mode.auto", detail: "composer.mode.autoDetail" },
  bypass: { icon: LockOpen, label: "composer.mode.bypass", detail: "composer.mode.bypassDetail" },
} as const satisfies Record<AgentMode, { icon: typeof Hand; label: AppTextKey; detail: AppTextKey }>;

export function ComposerModeMenu(props: ComposerModeMenuProps) {
  const { t } = useText();
  const [confirming, setConfirming] = createSignal(false);
  const name = () => t(MODE_VIEW[props.mode].label);
  const label = () => t("composer.mode.label", { mode: name() });
  const save = (mode: AgentMode) => {
    void props.onChange(mode).catch(() => toast.error(t("composer.mode.failed")));
  };
  const choose = (mode: AgentMode) => {
    if (mode === props.mode) return;
    if (mode === "bypass") setConfirming(true);
    else save(mode);
  };
  return (
    <>
      <DropdownMenu.Root placement="top-start" gutter={8} modal={false}>
        <DropdownMenu.Trigger class="composer-mode" data-mode={props.mode} aria-label={label()} title={label()}>
          <Dynamic component={MODE_VIEW[props.mode].icon} class="composer-mode-icon" aria-hidden="true" />
          <span class="composer-mode-name">{name()}</span>
          <ChevronDown class="composer-mode-chevron" aria-hidden="true" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content class="composer-mode-menu" aria-label={t("composer.mode.title")}>
            <For each={MODE_ORDER.filter((mode) => props.modes.includes(mode))}>
              {(mode) => (
                <DropdownMenu.Item
                  role="menuitemradio"
                  aria-checked={mode === props.mode ? "true" : "false"}
                  class={{ "ui-action-menu-danger": mode === "bypass" }}
                  onSelectAfterClose={() => choose(mode)}
                >
                  <Dynamic component={MODE_VIEW[mode].icon} class="composer-mode-icon" aria-hidden="true" />
                  <span class="composer-mode-option">
                    <strong>{t(MODE_VIEW[mode].label)}</strong>
                    <span>{t(MODE_VIEW[mode].detail)}</span>
                  </span>
                  <Show when={mode === props.mode}>
                    <Check aria-hidden="true" />
                  </Show>
                </DropdownMenu.Item>
              )}
            </For>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <ConfirmDialog
        open={confirming()}
        tone="default"
        initialFocus="cancel"
        title={t("composer.mode.bypassTitle")}
        description={t(
          props.asksWhenTold ? "composer.mode.bypassDescriptionAskFirst" : "composer.mode.bypassDescription",
        )}
        cancelLabel={t("common.cancel")}
        confirmLabel={t("composer.mode.bypassConfirm")}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          save("bypass");
        }}
      />
    </>
  );
}
