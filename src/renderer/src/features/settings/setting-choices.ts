import {
  APP_APPEARANCES,
  type AppFontFamily,
  type ChatBackgroundColor,
  DEFAULT_APP_APPEARANCE,
  DEFAULT_TRANSPARENT_WINDOW,
} from "@dani-dex/contracts/app-appearance";
import {
  AGENT_DOCK_SIZE_LIMITS,
  type AgentDockEdge,
  APP_INTERFACE_SIZES,
  APP_LOGO_COLORS,
  type AvatarColor,
  DEFAULT_APP_INTERFACE_SIZE,
  DEFAULT_APP_LOGO_COLOR,
  DEFAULT_QUIT_GUARD,
  type ExternalLinkTarget,
  externalLinkAppName,
  QUIT_GUARDS,
} from "@dani-dex/contracts/ipc";
import type { AppTextKey } from "@dani-dex/i18n";
import { APP_LANGUAGE_OPTIONS } from "@dani-dex/i18n/languages";
import {
  CHAT_BACKDROP_LABEL,
  CHAT_BACKDROP_SCENES,
  isChatBackdropScene,
} from "@dani-dex/ui/features/conversation/chat-backdrop";
import {
  CHAT_BUBBLE_STYLE_LABEL,
  CHAT_BUBBLE_STYLES,
  DEFAULT_CHAT_BUBBLE_STYLE,
} from "@dani-dex/ui/features/conversation/own-bubble";
import { SEND_SHORTCUT_MODES } from "@dani-dex/ui/features/conversation/send-shortcut";
import {
  APPEARANCE_KEYS,
  type AppearanceSelectValue,
  appearanceChangeOfSelectValue,
} from "@dani-dex/ui/features/settings/AppearanceSelect";
import {
  ACTION_SOUND_CHOICES,
  DEFAULT_GENERAL_SETTINGS,
  type GeneralSettingsValue,
  TASK_SOUND_CHOICES,
} from "@dani-dex/ui/features/settings/app-settings";
import { useChatColorName } from "@dani-dex/ui/features/settings/ChatColorPicker";
import {
  defaultShortcut,
  SHORTCUT_COMMANDS,
  SHORTCUT_TITLES,
  shortcutRefusal,
  shortcutText,
} from "@dani-dex/ui/features/settings/keyboard-shortcuts";
import { LOGO_COLOR_LABEL } from "@dani-dex/ui/features/settings/LogoColorPicker";
import { UPDATE_TRACK_LABELS } from "@dani-dex/ui/features/settings/SettingsUpdatesTab";
import { SOUND_CHOICE_NAME } from "@dani-dex/ui/features/settings/SoundChoiceSelect";
import { SIDEBAR_CHAT_ORDER_LABEL, SIDEBAR_CHAT_ORDERS } from "@dani-dex/ui/features/sidebar/sidebar-types";
import { useText } from "@dani-dex/ui/text";
import { createMemo, flush, untrack } from "solid-js";
import { useAppearanceChoice } from "../../appearance-choice";
import { setChatBackdrop, useChatBackdrop } from "../../chat-backdrop-preference";
import { setChatBubbleStyle, useChatBubbleStyle } from "../../chat-bubble-style-preference";
import { useI18n } from "../../i18n-context";
import { useInterfaceSizeChoice } from "../../interface-size";
import {
  resetShortcuts,
  setShortcut,
  shortcutEnvironment,
  shortcutLabel,
  useShortcutOverrides,
} from "../../keyboard-shortcut-preference";
import { useLayout } from "../../layout";
import { useLogoColorChoice } from "../../logo-color";
import { motionEffectDefault, setMotionEffect, useMotionEffect } from "../../motion-preference";
import { usePlatform } from "../../platform";
import { useAuth } from "../account/account-context";
import {
  type AgentDockPlacement,
  DEFAULT_AGENT_DOCK_PREFERENCE,
  setAgentDockPreference,
  useAgentDockPreference,
} from "../agent-dock/agent-dock-preference";
import { useUpdates } from "../updates/updates-context";
import { EDGE_LABEL, PLACEMENT_LABEL } from "./SettingsAgentDockTab";
import { QUIT_GUARD_LABEL } from "./SettingsGeneralTab";
import { showSaveFailure, useSettings } from "./settings-context";
import type { OfferedOption } from "./settings-search";
import { type SettingsTab, settingsTabShown } from "./settings-tabs";

const DEFAULT_CHAT_ORDER = "unread-group";
const READ_AT_START: ReadonlySet<string> = new Set<keyof GeneralSettingsValue>([
  "sendShortcut",
  "restoreLastWorkspace",
  "showAgentSteps",
  "compactMessageActions",
  "taskSound",
  "soundFeedback",
  "soundTheme",
]);
const DOCK_PLACEMENTS: readonly AgentDockPlacement[] = ["screen", "window"];
const DOCK_EDGES: readonly AgentDockEdge[] = ["right", "left"];

export interface SettingOption extends OfferedOption {
  set: () => void;
}

export interface SettingChoice {
  id: string;
  tab: SettingsTab;
  anchor: AppTextKey;
  title: string;
  valueLabel: string;
  defaultLabel: string;
  changed: boolean;
  known: boolean;
  options: readonly SettingOption[];
  restore: () => void;
  reset: (() => void) | undefined;
  resetPatch?: Partial<GeneralSettingsValue> | undefined;
  resetTogether?: (() => void) | undefined;
}

interface ChoiceInput<Value> {
  tab: SettingsTab;
  anchor: AppTextKey;
  titleKey?: AppTextKey;
  value: Value;
  fallback: Value;
  label: (value: Value) => string;
  options?: readonly Value[];
  words?: (value: Value) => string | undefined;
  turns?: (value: Value) => OfferedOption["turns"];
  known?: boolean;
  set: (value: Value) => void;
  resetPatch?: Partial<GeneralSettingsValue>;
}

export function useSettingChoices() {
  const { t, format } = useText();
  const i18n = useI18n();
  const settings = useSettings();
  const platform = usePlatform();
  const auth = useAuth();
  const layout = useLayout();
  const appearance = useAppearanceChoice();
  const interfaceSize = useInterfaceSizeChoice();
  const logoColor = useLogoColorChoice();
  const bubbleStyle = useChatBubbleStyle();
  const backdrop = useChatBackdrop();
  const backgroundBlur = useMotionEffect("backgroundBlur");
  const movingFaces = useMotionEffect("movingFaces");
  const dock = useAgentDockPreference();
  const shortcutOverrides = useShortcutOverrides();
  const colorName = useChatColorName();
  const updates = useUpdates();

  const percent = (value: number) => format.percent(value / 100);
  const update = (patch: Partial<GeneralSettingsValue>) =>
    settings.updateGeneralSettings({ ...untrack(settings.generalSettings), ...patch });

  const readAlready = (patch: Partial<GeneralSettingsValue> = {}) =>
    settings.preferencesLoaded() || Object.keys(patch).every((key) => READ_AT_START.has(key));

  function choice<Value extends string | number | boolean | null>(input: ChoiceInput<Value>): SettingChoice {
    const title = t(input.titleKey ?? input.anchor);
    const set = (value: Value) => () => input.set(value);
    const known = input.known ?? readAlready(input.resetPatch);
    return {
      id: `${input.tab}:${input.titleKey ?? input.anchor}`,
      tab: input.tab,
      anchor: input.anchor,
      title,
      valueLabel: input.label(input.value),
      defaultLabel: input.label(input.fallback),
      changed: known && input.value !== input.fallback,
      known,
      options: (input.options ?? []).map((option) => ({
        label: input.label(option),
        words: input.words?.(option),
        turns: input.turns?.(option),
        active: option === input.value,
        set: set(option),
      })),
      restore: set(input.value),
      reset: set(input.fallback),
      resetPatch: input.resetPatch,
    };
  }

  const switchLabel = (on: boolean) => t(on ? "settings.home.on" : "settings.home.off");

  function toggle(input: Omit<ChoiceInput<boolean>, "label" | "options" | "words" | "turns">): SettingChoice {
    return choice({ ...input, label: switchLabel, options: [true, false], turns: (on) => (on ? "on" : "off") });
  }

  type SwitchKey = {
    [Key in keyof GeneralSettingsValue]: GeneralSettingsValue[Key] extends boolean | null ? Key : never;
  }[keyof GeneralSettingsValue];

  function generalSwitch(
    tab: SettingsTab,
    anchor: AppTextKey,
    key: SwitchKey,
    fallback: boolean | null = DEFAULT_GENERAL_SETTINGS[key],
  ): SettingChoice[] {
    const value = settings.generalSettings()[key];
    if (value === null || fallback === null) return [];
    return [
      toggle({ tab, anchor, value, fallback, set: (on) => update({ [key]: on }), resetPatch: { [key]: fallback } }),
    ];
  }

  const offeredWhen = (live: boolean, items: readonly SettingChoice[]): SettingChoice[] =>
    items.map((item) => (live ? item : { ...item, options: [] }));

  function themeLabel(value: AppearanceSelectValue): string {
    const change = appearanceChangeOfSelectValue(value);
    if ("appearance" in change) return t(APPEARANCE_KEYS[change.appearance]);
    return appearance.palettes().find((palette) => palette.id === change.palette)?.name ?? "";
  }

  function themeWords(value: AppearanceSelectValue): string | undefined {
    if (value === "light") return t("settings.words.light");
    return value === "dark" ? t("settings.words.dark") : undefined;
  }

  function linkLabel(target: ExternalLinkTarget): string {
    if (target.kind === "openbot") return t("settings.externalLinks.openbot");
    if (target.kind === "default") return t("settings.externalLinks.defaultBrowser");
    return externalLinkAppName(target.path);
  }

  const languageNames = createMemo(() => new Intl.DisplayNames([i18n.locale()], { type: "language" }));

  function generalChoices(): SettingChoice[] {
    const value = settings.generalSettings();
    const mac = platform.appInfo()?.platform === "darwin";
    const link = value.externalLinkTarget;
    const linkTarget = (kind: string): ExternalLinkTarget =>
      kind === "default" || kind === "openbot" ? { kind } : { kind: "app", path: kind };
    return [
      choice({
        tab: "general",
        anchor: "settings.sendShortcut.title",
        value: value.sendShortcut,
        fallback: DEFAULT_GENERAL_SETTINGS.sendShortcut,
        options: SEND_SHORTCUT_MODES,
        label: (mode) =>
          t(
            mode === "enter"
              ? "settings.sendShortcut.enter"
              : mac
                ? "settings.sendShortcut.modEnterMac"
                : "settings.sendShortcut.modEnterWin",
          ),
        set: (sendShortcut) => update({ sendShortcut }),
        resetPatch: { sendShortcut: DEFAULT_GENERAL_SETTINGS.sendShortcut },
      }),
      choice({
        tab: "general",
        anchor: "sidebar.order.title",
        value: layout.sidebarChatOrder(),
        fallback: DEFAULT_CHAT_ORDER,
        options: SIDEBAR_CHAT_ORDERS,
        label: (order) => t(SIDEBAR_CHAT_ORDER_LABEL[order]),
        set: layout.setSidebarChatOrder,
      }),
      ...generalSwitch("general", "settings.showAgentSteps.title", "showAgentSteps"),
      ...generalSwitch("general", "settings.compactMessageActions.title", "compactMessageActions"),
      choice<string>({
        tab: "general",
        anchor: "settings.externalLinks.title",
        value: link.kind === "app" ? link.path : link.kind,
        fallback: "default",
        options: ["default", "openbot"],
        label: (kind) => linkLabel(linkTarget(kind)),
        set: (kind) => update({ externalLinkTarget: linkTarget(kind) }),
        resetPatch: { externalLinkTarget: DEFAULT_GENERAL_SETTINGS.externalLinkTarget },
      }),
    ];
  }

  function lookChoices(): SettingChoice[] {
    const systemFont = platform.appInfo()?.platform === "darwin";
    const scene = backdrop();
    const chatColor = auth.signedInAccount()?.chatColor ?? null;
    const background = (value: ChatBackgroundColor | null) =>
      value === null ? t("settings.chatBackground.default") : colorName(value);
    return [
      choice<AppearanceSelectValue>({
        tab: "appearance",
        anchor: "settings.appearance.theme.title",
        value: appearance.theme(),
        known: appearance.loaded(),
        fallback: DEFAULT_APP_APPEARANCE,
        options: APP_APPEARANCES,
        label: themeLabel,
        words: themeWords,
        set: appearance.changeTheme,
      }),
      ...(systemFont
        ? [
            toggle({
              tab: "appearance",
              anchor: "settings.appearance.transparentWindow.title",
              value: appearance.transparentWindow(),
              known: appearance.loaded(),
              fallback: DEFAULT_TRANSPARENT_WINDOW,
              set: appearance.changeTransparentWindow,
            }),
          ]
        : []),
      choice({
        tab: "appearance",
        anchor: "settings.logoColor.title",
        value: logoColor.color(),
        known: logoColor.loaded(),
        fallback: DEFAULT_APP_LOGO_COLOR,
        options: APP_LOGO_COLORS,
        label: (color) => t(LOGO_COLOR_LABEL[color]),
        set: logoColor.changeColor,
      }),
      choice<AvatarColor | null>({
        tab: "appearance",
        anchor: "settings.chatColor.title",
        value: chatColor,
        fallback: null,
        label: colorName,
        set: (color) => void auth.setChatColor(color).catch(showSaveFailure),
      }),
      choice({
        tab: "appearance",
        anchor: "settings.bubbleStyle.title",
        value: bubbleStyle(),
        fallback: DEFAULT_CHAT_BUBBLE_STYLE,
        options: CHAT_BUBBLE_STYLES,
        label: (style) => t(CHAT_BUBBLE_STYLE_LABEL[style]),
        set: setChatBubbleStyle,
      }),
      choice<ChatBackgroundColor | null>({
        tab: "appearance",
        anchor: "settings.chatBackground.title",
        titleKey: "settings.chatBackground.light",
        value: appearance.chatBackgroundLight(),
        known: appearance.loaded(),
        fallback: null,
        label: background,
        set: appearance.changeChatBackgroundLight,
      }),
      choice<ChatBackgroundColor | null>({
        tab: "appearance",
        anchor: "settings.chatBackground.title",
        titleKey: "settings.chatBackground.dark",
        value: appearance.chatBackgroundDark(),
        known: appearance.loaded(),
        fallback: null,
        label: background,
        set: appearance.changeChatBackgroundDark,
      }),
      choice({
        tab: "appearance",
        anchor: "settings.chatBackdrop.title",
        value: scene,
        fallback: null,
        options: [null, ...CHAT_BACKDROP_SCENES],
        label: (value) => {
          if (value === null) return t("settings.chatBackdrop.none");
          return isChatBackdropScene(value) ? t(CHAT_BACKDROP_LABEL[value]) : t("settings.home.ownPicture");
        },
        set: setChatBackdrop,
      }),
      choice({
        tab: "appearance",
        anchor: "settings.language.title",
        value: i18n.language(),
        fallback: "system",
        options: APP_LANGUAGE_OPTIONS.map((option) => option.id),
        label: (id) =>
          id === "system"
            ? t("settings.language.system")
            : (APP_LANGUAGE_OPTIONS.find((option) => option.id === id)?.label ?? id),
        words: (id) => (id === "system" ? undefined : languageNames().of(id)),
        set: i18n.changeLanguage,
      }),
      choice({
        tab: "appearance",
        anchor: "settings.interfaceSize.title",
        value: interfaceSize.percent(),
        known: interfaceSize.loaded(),
        fallback: DEFAULT_APP_INTERFACE_SIZE,
        options: APP_INTERFACE_SIZES,
        label: percent,
        set: interfaceSize.changePercent,
      }),
      choice<AppFontFamily | null>({
        tab: "appearance",
        anchor: "settings.interfaceFont.title",
        value: appearance.interfaceFont(),
        known: appearance.loaded(),
        fallback: null,
        label: (font) =>
          font ?? t(systemFont ? "settings.interfaceFont.defaultSystem" : "settings.interfaceFont.default"),
        set: appearance.changeInterfaceFont,
      }),
      choice<AppFontFamily | null>({
        tab: "appearance",
        anchor: "settings.codeFont.title",
        value: appearance.codeFont(),
        known: appearance.loaded(),
        fallback: null,
        label: (font) => font ?? t("settings.codeFont.default"),
        set: appearance.changeCodeFont,
      }),
      toggle({
        tab: "appearance",
        anchor: "settings.backgroundBlur.title",
        value: backgroundBlur(),
        fallback: motionEffectDefault(),
        set: (on) => setMotionEffect("backgroundBlur", on),
      }),
      toggle({
        tab: "appearance",
        anchor: "settings.movingFaces.title",
        value: movingFaces(),
        fallback: motionEffectDefault(),
        set: (on) => setMotionEffect("movingFaces", on),
      }),
    ];
  }

  function interruptionChoices(): SettingChoice[] {
    const value = settings.generalSettings();
    return [
      ...generalSwitch("notifications", "settings.desktopNotifications.title", "desktopNotifications"),
      ...offeredWhen(
        value.desktopNotifications,
        generalSwitch("notifications", "settings.notificationPreview.title", "notificationPreview"),
      ),
      choice({
        tab: "notifications",
        anchor: "settings.taskSound.title",
        value: value.taskSound,
        fallback: DEFAULT_GENERAL_SETTINGS.taskSound,
        options: TASK_SOUND_CHOICES,
        label: (sound) => t(SOUND_CHOICE_NAME[sound]),
        words: (sound) => (sound === "off" ? t("settings.words.silent") : undefined),
        turns: (sound) => (sound === "off" ? "off" : undefined),
        set: (taskSound) => update({ taskSound }),
        resetPatch: { taskSound: DEFAULT_GENERAL_SETTINGS.taskSound },
      }),
      choice({
        tab: "notifications",
        anchor: "settings.soundFeedback.title",
        value: value.soundFeedback ? value.soundTheme : "off",
        fallback: "off",
        options: ACTION_SOUND_CHOICES,
        label: (sound) => t(SOUND_CHOICE_NAME[sound]),
        turns: (sound) => (sound === "off" ? "off" : undefined),
        set: (sound) => update(sound === "off" ? { soundFeedback: false } : { soundFeedback: true, soundTheme: sound }),
        resetPatch: { soundFeedback: false, soundTheme: DEFAULT_GENERAL_SETTINGS.soundTheme },
      }),
    ];
  }

  function computerChoices(): SettingChoice[] {
    const mac = platform.appInfo()?.platform === "darwin";
    const quitGuard = settings.generalSettings().quitGuard;
    return [
      ...generalSwitch("app-behavior", "settings.restoreWorkspace.title", "restoreLastWorkspace"),
      ...generalSwitch("app-behavior", "settings.keepRemoteSessions.title", "keepRemoteSessions"),
      ...(quitGuard === null
        ? []
        : [
            choice({
              tab: "app-behavior",
              anchor: "settings.quitGuard.title",
              value: quitGuard,
              fallback: DEFAULT_QUIT_GUARD,
              options: QUIT_GUARDS,
              label: (guard) => t(QUIT_GUARD_LABEL[guard]),
              set: (next) => update({ quitGuard: next }),
              resetPatch: { quitGuard: DEFAULT_QUIT_GUARD },
            }),
          ]),
      ...generalSwitch(
        "app-behavior",
        mac ? "settings.menuBar.title" : "settings.keepRunning.title",
        "keepRunningInBackground",
        mac,
      ),
      ...generalSwitch("app-behavior", "settings.keepAwake.title", "keepAwake", false),
      ...offeredWhen(
        settings.generalSettings().keepAwake === true,
        generalSwitch("app-behavior", "settings.keepAwakeOnBattery.title", "keepAwakeOnBattery", false),
      ),
    ];
  }

  function islandChoices(): SettingChoice[] {
    const value = settings.generalSettings();
    const mac = platform.appInfo()?.platform === "darwin";
    const width = value.macBookNotchWidthPercent;
    const height = value.macBookNotchHeightPercent;
    const show = mac ? "settings.notch.show.title" : "settings.notch.show.titleTopOfScreen";
    return [
      ...generalSwitch("dynamic-island", show, "macBookNotch"),
      ...offeredWhen(value.macBookNotch, [
        ...generalSwitch("dynamic-island", "settings.notch.idle.title", "macBookNotchIdle"),
        ...generalSwitch("dynamic-island", "settings.notch.autoHide.title", "macBookNotchAutoHide"),
        ...generalSwitch("dynamic-island", "settings.notch.displays.title", "macBookNotchAdditionalDisplays"),
        ...(mac ? generalSwitch("dynamic-island", "settings.notch.haptics.title", "macBookNotchHaptics") : []),
      ]),
      choice({
        tab: "dynamic-island",
        anchor: "settings.notch.size.title",
        titleKey: "settings.notch.size.width",
        value: width,
        fallback: DEFAULT_GENERAL_SETTINGS.macBookNotchWidthPercent,
        label: percent,
        set: (next) => update({ macBookNotchWidthPercent: next }),
        resetPatch: { macBookNotchWidthPercent: DEFAULT_GENERAL_SETTINGS.macBookNotchWidthPercent },
      }),
      choice({
        tab: "dynamic-island",
        anchor: "settings.notch.size.title",
        titleKey: "settings.notch.size.height",
        value: height,
        fallback: DEFAULT_GENERAL_SETTINGS.macBookNotchHeightPercent,
        label: percent,
        set: (next) => update({ macBookNotchHeightPercent: next }),
        resetPatch: { macBookNotchHeightPercent: DEFAULT_GENERAL_SETTINGS.macBookNotchHeightPercent },
      }),
    ];
  }

  function dockChoices(): SettingChoice[] {
    const value = dock();
    const usual = DEFAULT_AGENT_DOCK_PREFERENCE;
    return [
      toggle({
        tab: "agent-dock",
        anchor: "settings.agentDock.show.title",
        value: value.shown,
        fallback: usual.shown,
        set: (shown) => setAgentDockPreference({ shown }),
      }),
      ...offeredWhen(value.shown, [
        choice({
          tab: "agent-dock",
          anchor: "settings.agentDock.placement.title",
          value: value.placement,
          fallback: usual.placement,
          options: DOCK_PLACEMENTS,
          label: (placement) => t(PLACEMENT_LABEL[placement]),
          set: (placement) => setAgentDockPreference({ placement }),
        }),
        choice({
          tab: "agent-dock",
          anchor: "settings.agentDock.edge.title",
          value: value.edge,
          fallback: usual.edge,
          options: DOCK_EDGES,
          label: (edge) => t(EDGE_LABEL[edge]),
          set: (edge) => setAgentDockPreference({ edge }),
        }),
        choice<number>({
          tab: "agent-dock",
          anchor: "settings.agentDock.size.title",
          value: value.sizePercent,
          fallback: AGENT_DOCK_SIZE_LIMITS.default,
          label: percent,
          set: (sizePercent) => setAgentDockPreference({ sizePercent }),
        }),
        toggle({
          tab: "agent-dock",
          anchor: "settings.agentDock.autoHide.title",
          value: value.autoHide,
          fallback: usual.autoHide,
          set: (autoHide) => setAgentDockPreference({ autoHide }),
        }),
        toggle({
          tab: "agent-dock",
          anchor: "settings.agentDock.edgeStrip.title",
          value: value.edgeStrip,
          fallback: usual.edgeStrip,
          set: (edgeStrip) => setAgentDockPreference({ edgeStrip }),
        }),
        toggle({
          tab: "agent-dock",
          anchor: "settings.agentDock.results.title",
          value: value.results,
          fallback: usual.results,
          set: (results) => setAgentDockPreference({ results }),
        }),
        toggle({
          tab: "agent-dock",
          anchor: "settings.agentDock.activeSeats.title",
          value: value.activeSeats,
          fallback: usual.activeSeats,
          set: (activeSeats) => setAgentDockPreference({ activeSeats }),
        }),
      ]),
    ];
  }

  function updateChoices(): SettingChoice[] {
    return [
      choice({
        tab: "updates",
        anchor: "settings.updates.track.title",
        value: settings.generalSettings().updateTrack,
        fallback: DEFAULT_GENERAL_SETTINGS.updateTrack,
        label: (track) => t(UPDATE_TRACK_LABELS[track]),
        set: (updateTrack) => update({ updateTrack }),
        resetPatch: { updateTrack: DEFAULT_GENERAL_SETTINGS.updateTrack },
      }),
      ...(updates.status().managedByHost === true
        ? []
        : [
            ...generalSwitch("updates", "settings.updates.autoDownload.title", "autoDownloadUpdates"),
            ...generalSwitch("updates", "settings.updates.autoInstall.title", "autoInstallUpdates"),
            ...offeredWhen(false, generalSwitch("updates", "settings.updates.allowRemote.title", "allowRemoteUpdates")),
          ]),
    ];
  }

  function shortcutChoices(): SettingChoice[] {
    const overrides = shortcutOverrides();
    const environment = shortcutEnvironment();
    return SHORTCUT_COMMANDS.filter((command) => overrides[command]).map((command): SettingChoice => {
      const usual = defaultShortcut(command, environment);
      const own = overrides[command] ?? null;
      const refused = shortcutRefusal(command, usual, overrides, environment) !== null;
      return {
        id: `keyboard:${command}`,
        tab: "keyboard",
        anchor: SHORTCUT_TITLES[command],
        title: t(SHORTCUT_TITLES[command]),
        valueLabel: shortcutLabel(command, t),
        defaultLabel: shortcutText(usual, environment.platform, t),
        changed: true,
        known: true,
        options: [],
        restore: () => setShortcut(command, own),
        reset: refused ? undefined : () => setShortcut(command, null),
        resetTogether: resetShortcuts,
      };
    });
  }

  const choices = createMemo((): SettingChoice[] => {
    const shown = (tab: SettingsTab) =>
      settingsTabShown(tab, {
        platform: platform.appInfo()?.platform,
        chatWindow: platform.chatWindow !== null,
      });
    return [
      ...lookChoices(),
      ...interruptionChoices(),
      ...generalChoices(),
      ...computerChoices(),
      ...(shown("dynamic-island") ? islandChoices() : []),
      ...(shown("agent-dock") ? dockChoices() : []),
      ...updateChoices(),
      ...shortcutChoices(),
    ];
  });

  function resetAll(items: readonly SettingChoice[]): void {
    const patches = items.flatMap((item) => (item.resetPatch ? [item.resetPatch] : []));
    if (patches.length > 0) update(Object.assign({}, ...patches));
    flush();
    const together = new Set(items.flatMap((item) => (item.resetTogether ? [item.resetTogether] : [])));
    for (const reset of together) reset();
    for (const item of items) {
      if (item.resetPatch || item.resetTogether) continue;
      item.reset?.();
      flush();
    }
  }

  return {
    choices,
    changed: () => choices().filter((item) => item.changed),
    resetAll,
  };
}
