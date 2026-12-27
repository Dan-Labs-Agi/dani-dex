import type { AgentMode } from "@dani-dex/contracts/ipc";
import { isOneOf } from "@dani-dex/contracts/runtime-values";
import type { AppTextKey } from "@dani-dex/i18n";
import {
  Check,
  CircleCheck,
  ClipboardList,
  ConfirmDialog,
  type ConfirmDialogTone,
  DropdownMenu,
  Hand,
  ShieldAlert,
  toast,
  Zap,
} from "@dani-dex/ui";
import { useText } from "@dani-dex/ui/text";
import { Dynamic } from "@solidjs/web";
import { createSignal, For, onCleanup, Show } from "solid-js";
import { watchComposerMenuGutter } from "./composer-menu-gutter";
import { MODEL_PICKER_GUTTER } from "./model-picker-lift";

export interface ComposerModeMenuProps {
  mode: AgentMode;
  modes: readonly AgentMode[];
  asksWhenTold: boolean;
  workspaceOnly: boolean;
  onChange: (mode: AgentMode) => Promise<void>;
}

const MODE_VIEW = {
  plan: { icon: ClipboardList, label: "composer.mode.plan", detail: "composer.mode.planDetail" },
  ask: { icon: Hand, label: "composer.mode.ask", detail: "composer.mode.askDetail" },
  auto: { icon: CircleCheck, label: "composer.mode.auto", detail: "composer.mode.autoDetail" },
  yolo: { icon: Zap, label: "composer.mode.yolo", detail: "composer.mode.yoloDetail" },
  bypass: { icon: ShieldAlert, label: "composer.mode.bypass", detail: "composer.mode.bypassDetail" },
} as const satisfies Record<AgentMode, { icon: typeof Hand; label: AppTextKey; detail: AppTextKey }>;

const CONFIRMED_MODES = ["yolo", "bypass"] as const satisfies readonly AgentMode[];
type ConfirmedMode = (typeof CONFIRMED_MODES)[number];

const CONFIRM_VIEW = {
  yolo: { tone: "default", title: "composer.mode.yoloTitle", confirm: "composer.mode.yoloConfirm" },
  bypass: { tone: "destructive", title: "composer.mode.bypassTitle", confirm: "composer.mode.bypassConfirm" },
} as const satisfies Record<ConfirmedMode, { tone: ConfirmDialogTone; title: AppTextKey; confirm: AppTextKey }>;

export function ComposerModeConfirm(props: {
  mode: ConfirmedMode;
  open: boolean;
  asksWhenTold: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useText();
  const description = () => {
    if (props.mode === "yolo") return t("composer.mode.yoloDescription");
    return t(props.asksWhenTold ? "composer.mode.bypassDescriptionAskFirst" : "composer.mode.bypassDescription");
  };
  return (
    <ConfirmDialog
      open={props.open}
      tone={CONFIRM_VIEW[props.mode].tone}
      initialFocus="cancel"
      icon={<Dynamic component={MODE_VIEW[props.mode].icon} />}
      confirmIcon={<Dynamic component={MODE_VIEW[props.mode].icon} aria-hidden="true" />}
      title={t(CONFIRM_VIEW[props.mode].title)}
      description={description()}
      cancelLabel={t("common.cancel")}
      confirmLabel={t(CONFIRM_VIEW[props.mode].confirm)}
      onCancel={props.onCancel}
      onConfirm={props.onConfirm}
    />
  );
}

export function ComposerModeMenu(props: ComposerModeMenuProps) {
  // Same rule as the model menu: the panel opens upward from a control inside the composer and must not land on it.
  const [gutter, setGutter] = createSignal(MODEL_PICKER_GUTTER);
  let stopWatching: (() => void) | undefined;
  const startWatching = (element: HTMLElement) => {
    stopWatching?.();
    stopWatching = watchComposerMenuGutter(element, setGutter);
  };
  onCleanup(() => stopWatching?.());

  const { t } = useText();
  const [confirming, setConfirming] = createSignal<ConfirmedMode | null>(null);
  const shown = () => (props.modes.includes(props.mode) ? props.mode : "ask");
  const name = () => t(MODE_VIEW[shown()].label);
  const label = () => t("composer.mode.label", { mode: name() });
  const detail = (mode: AgentMode) =>
    t(
      props.workspaceOnly && mode === shown() && mode !== "plan"
        ? "composer.mode.workspaceDetail"
        : MODE_VIEW[mode].detail,
    );
  const save = (mode: AgentMode) => {
    void props.onChange(mode).catch(() => toast.error(t("composer.mode.failed")));
  };
  const choose = (mode: AgentMode) => {
    if (mode === props.mode) return;
    if (isOneOf(CONFIRMED_MODES, mode)) setConfirming(mode);
    else save(mode);
  };
  return (
    <>
      <DropdownMenu.Root placement="top-start" gutter={gutter()} flip={false} modal={false}>
        <DropdownMenu.Trigger
          ref={(element) => startWatching(element)}
          class="composer-mode"
          data-mode={shown()}
          aria-label={label()}
          title={label()}
        >
          <Dynamic component={MODE_VIEW[shown()].icon} class="composer-mode-icon" aria-hidden="true" />
          <span class="composer-mode-name">{name()}</span>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content class="composer-mode-menu" aria-label={t("composer.mode.title")}>
            <div class="ui-menu-label" aria-hidden="true">
              {t("composer.mode.title")}
            </div>
            <For each={props.modes}>
              {(mode) => (
                <DropdownMenu.Item
                  role="menuitemradio"
                  aria-checked={mode === shown() ? "true" : "false"}
                  data-mode={mode}
                  onSelectAfterClose={() => choose(mode)}
                >
                  <Dynamic component={MODE_VIEW[mode].icon} class="composer-mode-icon" aria-hidden="true" />
                  <span class="composer-mode-option">
                    <strong>{t(MODE_VIEW[mode].label)}</strong>
                    <span>{detail(mode)}</span>
                  </span>
                  <Show when={mode === shown()}>
                    <Check aria-hidden="true" />
                  </Show>
                </DropdownMenu.Item>
              )}
            </For>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <For each={CONFIRMED_MODES}>
        {(mode) => (
          <ComposerModeConfirm
            mode={mode}
            open={confirming() === mode}
            asksWhenTold={props.asksWhenTold}
            onCancel={() => setConfirming(null)}
            onConfirm={() => {
              setConfirming(null);
              save(mode);
            }}
          />
        )}
      </For>
    </>
  );
}
