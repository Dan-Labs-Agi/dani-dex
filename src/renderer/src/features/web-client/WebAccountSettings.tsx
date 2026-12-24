import { type AppAppearance, isAppAppearance } from "@dani-dex/contracts/app-appearance";
import type { AppLanguage } from "@dani-dex/contracts/app-language";
import type { AvatarColor, CentralAuthUser } from "@dani-dex/contracts/ipc";
import type { AppTextKey } from "@dani-dex/i18n";
import {
  Button,
  ChartArea,
  CreditCard,
  Gift,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
  Keyboard,
  SettingsSection,
  SlidersHorizontal,
  SwitchField,
  Tabs,
  toast,
  UserRound,
} from "@dani-dex/ui";
import { documentColorScheme } from "@dani-dex/ui/document-color-scheme";
import { ReferralPanel } from "@dani-dex/ui/features/referral/ReferralPanel";
import { createReferralStore, type ReferralCalls } from "@dani-dex/ui/features/referral/referral-store";
import { AppearanceSelect } from "@dani-dex/ui/features/settings/AppearanceSelect";
import { ACTION_SOUND_CHOICES, TASK_SOUND_CHOICES } from "@dani-dex/ui/features/settings/app-settings";
import { ChatBackgroundSetting } from "@dani-dex/ui/features/settings/ChatBackgroundSetting";
import { ChatBubbleStyleSelect } from "@dani-dex/ui/features/settings/ChatBubbleStyleSelect";
import { OwnChatColorTrigger } from "@dani-dex/ui/features/settings/ChatColorSetting";
import { LanguageSelect } from "@dani-dex/ui/features/settings/LanguageSelect";
import { NotificationMatrix, NotificationScopeTitle } from "@dani-dex/ui/features/settings/NotificationMatrix";
import { SendShortcutSelect } from "@dani-dex/ui/features/settings/SendShortcutSelect";
import { SettingsDialogShell, type SettingsPagePlacement } from "@dani-dex/ui/features/settings/SettingsDialogShell";
import { SettingsProfileTab } from "@dani-dex/ui/features/settings/SettingsProfileTab";
import { SidebarChatOrderSelect } from "@dani-dex/ui/features/settings/SidebarChatOrderSelect";
import { SoundChoiceSelect } from "@dani-dex/ui/features/settings/SoundChoiceSelect";
import { createSettingsProfileStore } from "@dani-dex/ui/features/settings/stores/profile-store";
import { TalkKeyRecorder } from "@dani-dex/ui/features/settings/TalkKeyRecorder";
import { useText } from "@dani-dex/ui/text";
import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, Loading, onCleanup, Show } from "solid-js";
import { readActionSoundChoice, setActionSoundChoice } from "../../action-sounds";
import { setShowAgentSteps, useShowAgentSteps } from "../../agent-steps-preference";
import { setChatBubbleStyle, useChatBubbleStyle } from "../../chat-bubble-style-preference";
import { setCompactMessageActions, useCompactMessageActions } from "../../compact-message-actions-preference";
import { playSoundChoice, readTaskSound, setTaskSound } from "../../completion-sound";
import { webReportsEnabled } from "../../error-reports";
import { useLayout } from "../../layout";
import { currentDevicePlatform, setSendShortcutMode, useSendShortcutMode } from "../../send-shortcut-preference";
import { setVoiceTalkKey, useVoiceTalkKey } from "../conversation/voice-talk-key";
import { ChatBackdropSetting } from "../settings/ChatBackdropSetting";
import { type LiveVoiceAccountChoice, LiveVoiceAccountRow } from "../settings/LiveVoiceAccountRow";
import { MotionSwitches } from "../settings/MotionSwitches";
import { SettingsKeyboardTab } from "../settings/SettingsKeyboardTab";
import type { WebAccountCalls } from "./web-account";
import { sendWebAnalyticsChoice, setWebAnalyticsEnabled } from "./web-analytics";
import { setWebChatBackground, useWebChatBackground } from "./web-chat-background";
import { setWebLiveVoice, useWebLiveVoice } from "./web-live-voice";
import type { WebNotificationSettings } from "./web-notification-settings";

const TABS = ["profile", "usage", "preferences", "keyboard", "referral"] as const;
export type WebAccountSettingsTab = (typeof TABS)[number];

const TAB_ITEMS = {
  profile: {
    titleKey: "settings.tab.profile.title",
    descriptionKey: "settings.tab.profile.description",
    icon: UserRound,
  },
  usage: {
    titleKey: "usage.panel.title",
    descriptionKey: "settings.tab.usage.description",
    icon: ChartArea,
  },
  preferences: {
    titleKey: "webClient.settings.preferences.title",
    descriptionKey: "webClient.settings.preferences.description",
    icon: SlidersHorizontal,
  },
  keyboard: {
    titleKey: "settings.tab.keyboard.title",
    descriptionKey: "settings.tab.keyboard.description",
    icon: Keyboard,
  },
  referral: {
    titleKey: "settings.tab.referral.title",
    descriptionKey: "settings.tab.referral.description",
    icon: Gift,
  },
} as const satisfies Record<
  WebAccountSettingsTab,
  { titleKey: AppTextKey; descriptionKey: AppTextKey; icon: typeof UserRound }
>;

interface WebAccountSettingsProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  page: SettingsPagePlacement | undefined;
  account: CentralAuthUser;
  calls: WebAccountCalls;
  liveVoiceAccount?: LiveVoiceAccountChoice | undefined;
  language: AppLanguage;
  onChangeLanguage: (language: AppLanguage) => void;
  appearance: AppAppearance;
  onChangeAppearance: (appearance: AppAppearance) => void;
  onOpenBilling: () => void;
  referral: ReferralCalls;
  onSignOut: () => Promise<void>;
  notifications: WebNotificationSettings;
  notificationFocusRequest?: { serverId: string; nonce: number } | null | undefined;
  keyboardFocusRequest?: number | null | undefined;
  restoreFocusTarget: HTMLElement | null;
  tab: WebAccountSettingsTab;
  onTabChange: (tab: WebAccountSettingsTab) => void;
  usageAvailable: boolean;
  usage: JSX.Element;
}

export default function WebAccountSettings(props: WebAccountSettingsProps) {
  const [reportsEnabled, setReportsEnabled] = createSignal(webReportsEnabled());
  const { t, errorMessage } = useText();
  const saveChatColor = (color: AvatarColor | null) =>
    void props.calls
      .setChatColor(color)
      .catch((error: unknown) => toast.error(errorMessage(error, t("settings.preferences.saveFailed")), { error }));
  const activeTab = () => props.tab;
  const setActiveTab = (tab: WebAccountSettingsTab) => props.onTabChange(tab);
  const [taskSound, setTaskSoundChoice] = createSignal(readTaskSound());
  const sendShortcutMode = useSendShortcutMode();
  const layout = useLayout();
  const showAgentSteps = useShowAgentSteps();
  const compactMessageActions = useCompactMessageActions();
  const bubbleStyle = useChatBubbleStyle();
  const chatBackground = useWebChatBackground();
  const webLiveVoice = useWebLiveVoice();
  const talkKey = useVoiceTalkKey();
  const [soundChoice, setSoundChoice] = createSignal(readActionSoundChoice());
  const readSoundSettings = () => {
    setTaskSoundChoice(readTaskSound());
    setSoundChoice(readActionSoundChoice());
  };
  window.addEventListener("storage", readSoundSettings);
  onCleanup(() => window.removeEventListener("storage", readSoundSettings));
  let modalElement: HTMLElement | undefined;

  const profile = createSettingsProfileStore(
    {
      get open() {
        return props.open;
      },
      get account() {
        return props.account;
      },
      onUpdateAccountName: (name) => props.calls.updateName(name),
      onUpdateAccountAvatar: (image) => props.calls.updateAvatar(image),
      onListAccountSessions: () => props.calls.listSessions(),
      onRevokeAccountSession: (sessionId) => props.calls.revokeSession(sessionId),
    },
    () => activeTab() === "profile",
  );
  const referral = createReferralStore(
    () => props.referral,
    () => props.open && activeTab() === "referral",
  );
  const navItem = () => TAB_ITEMS[activeTab()];
  createEffect(
    () => (props.open ? props.notificationFocusRequest : null),
    (request) => {
      if (request) setActiveTab("preferences");
    },
  );
  createEffect(
    () => (props.open ? props.keyboardFocusRequest : null),
    (request) => {
      if (request) setActiveTab("keyboard");
    },
  );

  return (
    <Tabs.Root
      value={activeTab()}
      onChange={(value: string) => {
        const tab = TABS.find((candidate) => candidate === value);
        if (tab) setActiveTab(tab);
      }}
      orientation="vertical"
      activationMode="automatic"
      class="settings-modal-tabs-root"
    >
      <SettingsDialogShell
        class="app-settings-modal-shell"
        open={props.open}
        page={props.page}
        restoreFocusTarget={props.restoreFocusTarget}
        title={t(navItem().titleKey)}
        description={t(navItem().descriptionKey)}
        contentKey={activeTab()}
        onContentElement={(element) => (modalElement = element)}
        sidebar={
          <>
            <Tabs.List class="settings-modal-nav" aria-label={t("settings.sections.label")}>
              {TABS.map((tab) => {
                const item = TAB_ITEMS[tab];
                const NavIcon = item.icon;
                return (
                  <Show when={tab !== "usage" || props.usageAvailable}>
                    <Tabs.Trigger
                      class="settings-modal-nav-item"
                      value={tab}
                      aria-current={activeTab() === tab ? "page" : undefined}
                    >
                      <NavIcon aria-hidden="true" />
                      <span>{t(item.titleKey)}</span>
                    </Tabs.Trigger>
                  </Show>
                );
              })}
            </Tabs.List>
            <div class="settings-modal-nav">
              <Button
                variant="ghost"
                type="button"
                class="settings-modal-nav-item"
                onClick={() => {
                  props.onOpenChange(false);
                  props.onOpenBilling();
                }}
              >
                <CreditCard aria-hidden="true" />
                <span>{t("account.menu.billing")}</span>
              </Button>
            </div>
          </>
        }
      >
        <Tabs.Content value="profile" class="settings-modal-tab-panel profile-panel" data-tab="profile">
          <SettingsProfileTab
            store={profile}
            account={props.account}
            canListSessions
            canRevokeSession
            onSignOut={props.onSignOut}
          />
        </Tabs.Content>

        <Tabs.Content value="usage" class="settings-modal-tab-panel" data-tab="usage">
          <Loading>{props.usage}</Loading>
        </Tabs.Content>

        <Tabs.Content value="keyboard" class="settings-modal-tab-panel" data-tab="keyboard">
          <SettingsKeyboardTab />
        </Tabs.Content>

        <Tabs.Content value="referral" class="settings-modal-tab-panel" data-tab="referral">
          <ReferralPanel store={referral} available />
        </Tabs.Content>

        <Tabs.Content value="preferences" class="settings-modal-tab-panel" data-tab="preferences">
          <SettingsSection title={t("settings.appBehavior.title")}>
            <ItemGroup class="settings-modal-card">
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemTitle>{t("settings.sendShortcut.title")}</ItemTitle>
                  <ItemDescription>{t("settings.sendShortcut.description")}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <SendShortcutSelect
                    value={sendShortcutMode()}
                    onChange={(mode) => setSendShortcutMode(mode)}
                    devicePlatform={currentDevicePlatform()}
                    {...(modalElement ? { mount: modalElement } : {})}
                  />
                </ItemActions>
              </Item>
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemTitle>{t("sidebar.order.title")}</ItemTitle>
                  <ItemDescription>{t("settings.chatOrder.description")}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <SidebarChatOrderSelect
                    value={layout.sidebarChatOrder()}
                    onChange={layout.setSidebarChatOrder}
                    {...(modalElement ? { mount: modalElement } : {})}
                  />
                </ItemActions>
              </Item>
              <SwitchField
                checked={layout.railNames()}
                onChange={layout.setRailNames}
                label={t("settings.iconNames.title")}
                description={t("settings.iconNames.description")}
              />
              <SwitchField
                checked={showAgentSteps()}
                onChange={(checked) => setShowAgentSteps(checked)}
                label={t("settings.showAgentSteps.title")}
                description={t("settings.showAgentSteps.description")}
              />
              <SwitchField
                checked={compactMessageActions()}
                onChange={(checked) => setCompactMessageActions(checked)}
                label={t("settings.compactMessageActions.title")}
                description={t("settings.compactMessageActions.description")}
              />
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemTitle>{t("settings.language.title")}</ItemTitle>
                  <ItemDescription>{t("settings.language.description")}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <LanguageSelect
                    value={props.language}
                    onChange={props.onChangeLanguage}
                    {...(modalElement ? { mount: modalElement } : {})}
                  />
                </ItemActions>
              </Item>
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemTitle>{t("settings.appearance.theme.title")}</ItemTitle>
                  <ItemDescription>{t("settings.appearance.theme.description")}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <AppearanceSelect
                    value={props.appearance}
                    onChange={(value) => {
                      if (isAppAppearance(value)) props.onChangeAppearance(value);
                    }}
                    {...(modalElement ? { mount: modalElement } : {})}
                  />
                </ItemActions>
              </Item>
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemTitle>{t("settings.chatColor.title")}</ItemTitle>
                  <ItemDescription>{t("settings.chatColor.description")}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <OwnChatColorTrigger value={props.account.chatColor ?? null} onChange={saveChatColor} />
                </ItemActions>
              </Item>
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemTitle>{t("settings.bubbleStyle.title")}</ItemTitle>
                  <ItemDescription>{t("settings.bubbleStyle.description")}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <ChatBubbleStyleSelect
                    value={bubbleStyle()}
                    onChange={setChatBubbleStyle}
                    {...(modalElement ? { mount: modalElement } : {})}
                  />
                </ItemActions>
              </Item>
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemTitle>{t("settings.chatBackground.title")}</ItemTitle>
                  <ItemDescription>{t("settings.chatBackground.description")}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <ChatBackgroundSetting
                    scheme={documentColorScheme()}
                    light={chatBackground().chatBackgroundLight}
                    dark={chatBackground().chatBackgroundDark}
                    onChange={setWebChatBackground}
                  />
                </ItemActions>
              </Item>
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemTitle>{t("settings.chatBackdrop.title")}</ItemTitle>
                  <ItemDescription>{t("settings.chatBackdrop.description")}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <ChatBackdropSetting {...(modalElement ? { mount: modalElement } : {})} />
                </ItemActions>
              </Item>
              <MotionSwitches />
            </ItemGroup>
          </SettingsSection>
          <SettingsSection title={t("settings.voice.talk.section")}>
            <ItemGroup class="settings-modal-card">
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemTitle>{t("settings.voice.talkKey.title")}</ItemTitle>
                  <ItemDescription>{t("settings.voice.talkKey.description")}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <TalkKeyRecorder binding={talkKey()} onChange={(key) => setVoiceTalkKey(key, talkKey().platform)} />
                </ItemActions>
              </Item>
            </ItemGroup>
          </SettingsSection>
          <SettingsSection title={t("settings.voice.live.section")}>
            <ItemGroup class="settings-modal-card">
              <SwitchField
                checked={webLiveVoice()}
                onChange={(checked) => setWebLiveVoice(checked)}
                label={t("settings.voice.speech.codexLive.title")}
                description={t("settings.voice.speech.codexLive.serverDescription")}
              />
              <Show when={props.liveVoiceAccount}>
                {(choice) => (
                  <LiveVoiceAccountRow choice={choice()} disabled={!webLiveVoice()} selectMount={modalElement} />
                )}
              </Show>
            </ItemGroup>
          </SettingsSection>
          <SettingsSection title={t("settings.analytics.title")}>
            <ItemGroup class="settings-modal-card">
              <SwitchField
                checked={reportsEnabled()}
                onChange={(value) => {
                  setReportsEnabled(setWebAnalyticsEnabled(value));
                  sendWebAnalyticsChoice(props.calls)
                    .then(() => setReportsEnabled(webReportsEnabled()))
                    .catch(() => undefined);
                }}
                label={t("settings.analytics.title")}
                description={t("settings.analytics.webDescription")}
              />
            </ItemGroup>
          </SettingsSection>
          <SettingsSection
            title={
              <NotificationScopeTitle
                title={t("settings.notifications.whatYouHear")}
                scope="settings.notifications.allDevices"
              />
            }
          >
            <NotificationMatrix
              servers={props.notifications.matrixServers()}
              device="browser"
              onSetServerLevel={props.notifications.setServerLevel}
              onSetAgentLevel={props.notifications.setAgentLevel}
              onMute={props.notifications.mute}
              onUnmute={props.notifications.unmute}
              onRetry={props.notifications.retry}
              focusRequest={props.open ? props.notificationFocusRequest : null}
              menuMount={modalElement}
            />
          </SettingsSection>
          <SettingsSection title={t("settings.notifications.thisBrowser")}>
            <ItemGroup class="settings-modal-card">
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemTitle>{t("settings.taskSound.title")}</ItemTitle>
                  <ItemDescription>{t("settings.taskSound.description")}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <SoundChoiceSelect
                    label={t("settings.taskSound.title")}
                    choices={TASK_SOUND_CHOICES}
                    value={taskSound()}
                    onChange={(value) => {
                      setTaskSoundChoice(value);
                      setTaskSound(value);
                      playSoundChoice(value);
                    }}
                    onPreview={playSoundChoice}
                    mount={modalElement}
                  />
                </ItemActions>
              </Item>
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemTitle>{t("settings.soundFeedback.title")}</ItemTitle>
                  <ItemDescription>{t("settings.soundFeedback.description")}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <SoundChoiceSelect
                    label={t("settings.soundFeedback.title")}
                    choices={ACTION_SOUND_CHOICES}
                    value={soundChoice()}
                    onChange={(value) => {
                      setSoundChoice(value);
                      setActionSoundChoice(value);
                    }}
                    onPreview={playSoundChoice}
                    mount={modalElement}
                  />
                </ItemActions>
              </Item>
            </ItemGroup>
          </SettingsSection>
        </Tabs.Content>
      </SettingsDialogShell>
    </Tabs.Root>
  );
}
