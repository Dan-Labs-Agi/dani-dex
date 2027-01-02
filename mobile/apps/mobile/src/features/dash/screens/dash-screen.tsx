import { router } from "expo-router";
import { Button, Typography } from "heroui-native";
import { useThemeColor } from "heroui-native/hooks";
import { Check } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { AppState, Linking, View } from "react-native";
import { useAppUnlocked } from "@/features/app-lock/model/app-lock";
import { SettingsContent, SettingsRow, SettingsSection } from "@/features/settings/components/settings-content";
import { SheetFormField } from "@/shared/components/sheet-form-field";
import { haptics } from "@/shared/lib/haptics";
import { useText } from "@/shared/lib/text";
import { chatSignedIn, chatSignIn, chatSignOut } from "../chatgpt/account";
import { CloudBrainSection } from "../components/cloud-brain-section";
import { IosControlSection } from "../components/ios-control-section";
import { IosShortcutsSection } from "../components/ios-shortcuts-section";
import { SetupSection } from "../components/setup-section";
import {
  type DashProvider,
  loadDashChoice,
  loadDashKey,
  pickProvider,
  removeDashKey,
  saveDashChoice,
  saveDashKey,
} from "../model/dash-key";
import { dashNative, phoneControlSupported } from "../model/dash-native";
import { dashSupported, offeredProviders, startDash, stopDash, useDashSession } from "../model/dash-session";
import { usePhoneControl } from "../model/use-phone-control";

const PROVIDERS = {
  chatgpt: {
    name: "mobile.settings.dash.provider.chatgpt",
    keys: "",
    privacy: "mobile.settings.dash.privacyChatGpt",
  },
  gemini: {
    name: "mobile.settings.dash.provider.gemini",
    keys: "https://aistudio.google.com/apikey",
    privacy: "mobile.settings.dash.privacy",
  },
  openrouter: {
    name: "mobile.settings.dash.provider.openrouter",
    keys: "https://openrouter.ai/settings/keys",
    privacy: "mobile.settings.dash.privacyOpenRouter",
  },
} as const;

const FAILURES = {
  key: "mobile.settings.dash.failure.key",
  credit: "mobile.settings.dash.failure.credit",
  busy: "mobile.settings.dash.failure.busy",
  timeLimit: "mobile.settings.dash.failure.timeLimit",
  limit: "mobile.settings.dash.failure.limit",
  model: "mobile.settings.dash.failure.model",
  microphone: "mobile.settings.dash.failure.microphone",
  denied: "mobile.settings.dash.failure.denied",
  sharing: "mobile.settings.dash.failure.sharing",
  failed: "mobile.settings.dash.failure.failed",
} as const;

export function DashScreen() {
  const { t } = useText();
  const session = useDashSession();
  const ios = dashNative?.ios !== undefined;
  const { ready: control, connection, connecting } = usePhoneControl();
  const [provider, setProvider] = useState<DashProvider>("gemini");
  const [keys, setKeys] = useState<Partial<Record<DashProvider, string | null>>>({});
  const [loaded, setLoaded] = useState(false);
  const [signedIn, setSignedIn] = useState(chatSignedIn);
  const [signInProblem, setSignInProblem] = useState<string | null>(null);
  // ChatGPT has an account instead of a key.
  const stored = provider === "chatgpt" ? (signedIn && control ? "account" : null) : (keys[provider] ?? null);
  const [draft, setDraft] = useState("");
  const [storageFailed, setStorageFailed] = useState(false);
  const [tileByHand, setTileByHand] = useState(false);
  const [accent] = useThemeColor(["accent"]);
  const trimmed = draft.trim();
  const active = session.phase !== "idle";

  useEffect(() => {
    const load = async () => {
      const [gemini, openrouter, saved] = await Promise.all([
        loadDashKey("gemini"),
        loadDashKey("openrouter"),
        loadDashChoice(),
      ]);
      const found = { gemini, openrouter };
      setKeys(found);
      setProvider(pickProvider(saved, offeredProviders, (candidate) => found[candidate] !== null));
      setLoaded(true);
    };
    load().catch(() => setStorageFailed(true));
  }, []);

  const requested = useRef(false);
  // The lock only covers this screen, so on iOS a request waits for it here. Android asks before.
  const unlocked = useAppUnlocked() || !ios;
  // The widget and the Quick Settings tile ask for a session; it starts here once the key is read.
  useEffect(() => {
    if (!loaded) return;
    const start = () => {
      if (dashNative?.takeStartRequest()) requested.current = true;
      // The iPhone connects to its own services for a few seconds first.
      if (!requested.current || connecting || !unlocked) return;
      requested.current = false;
      if (stored) void startDash(provider, stored, control);
    };
    start();
    const subscriptions = [AppState.addEventListener("change", (next) => next === "active" && start())];
    if (ios && dashNative) subscriptions.push(dashNative.addListener("onStartRequest", start));
    return () => {
      for (const subscription of subscriptions) subscription.remove();
    };
  }, [loaded, provider, stored, control, connecting, unlocked, ios]);

  // Voice alone ends with the screen. With phone control the session goes on behind other apps.
  useEffect(
    () => () => {
      if (!useDashSession.getState().control) stopDash();
    },
    [],
  );

  const change = async (write: Promise<void>, next: string | null) => {
    try {
      await write;
      setKeys((current) => ({ ...current, [provider]: next }));
      setDraft("");
      setStorageFailed(false);
      void haptics.notification("success");
    } catch {
      setStorageFailed(true);
    }
  };

  if (!dashSupported) {
    return (
      <SettingsContent>
        <Typography.Paragraph className="px-4">{t("mobile.settings.dash.unsupported")}</Typography.Paragraph>
      </SettingsContent>
    );
  }

  const failure = storageFailed ? t("mobile.settings.saveFailed") : session.failure && t(FAILURES[session.failure]);

  return (
    <SettingsContent>
      <View className="gap-3">
        <Button
          variant={active ? "secondary" : "primary"}
          isDisabled={!active && !stored}
          onPress={() => (active ? stopDash() : stored && void startDash(provider, stored, control))}
        >
          <Button.Label>{t(active ? "mobile.settings.dash.stop" : "mobile.settings.dash.start")}</Button.Label>
        </Button>
        <Typography.Paragraph type="body-xs" className="px-4 text-center text-grouped-secondary">
          {t(`mobile.settings.dash.status.${session.phase}`)}
        </Typography.Paragraph>
        {failure ? (
          <Typography.Paragraph accessibilityRole="alert" type="body-xs" className="px-4 text-danger-text">
            {failure}
          </Typography.Paragraph>
        ) : null}
      </View>
      {phoneControlSupported && ios ? (
        <IosControlSection connection={connection} />
      ) : phoneControlSupported && control ? (
        <SettingsSection footer={t("mobile.settings.dash.controlHint")}>
          <SettingsRow>
            <Typography.Paragraph>{t("mobile.settings.dash.controlOn")}</Typography.Paragraph>
          </SettingsRow>
        </SettingsSection>
      ) : phoneControlSupported ? (
        <SetupSection />
      ) : null}
      {offeredProviders.length > 1 ? (
        <SettingsSection title={t("mobile.settings.dash.model")}>
          {offeredProviders.map((candidate) => (
            <SettingsRow
              key={candidate}
              disabled={active}
              disclosure={false}
              checked={candidate === provider}
              trailing={candidate === provider ? <Check size={18} color={accent} /> : null}
              onPress={() => {
                setProvider(candidate);
                setDraft("");
                void saveDashChoice(candidate).catch(() => setStorageFailed(true));
              }}
            >
              <Typography.Paragraph>{t(PROVIDERS[candidate].name)}</Typography.Paragraph>
            </SettingsRow>
          ))}
        </SettingsSection>
      ) : null}
      {phoneControlSupported ? (
        <SettingsSection footer={t("mobile.settings.dash.vaultHint")}>
          <SettingsRow onPress={() => router.push("/settings/dash-vault")}>
            <Typography.Paragraph>{t("mobile.settings.dash.vault")}</Typography.Paragraph>
          </SettingsRow>
          {ios ? null : (
            <SettingsRow onPress={() => dashNative?.addWidget()}>
              <Typography.Paragraph>{t("mobile.settings.dash.addWidget")}</Typography.Paragraph>
            </SettingsRow>
          )}
          {ios ? null : (
            <SettingsRow onPress={() => void dashNative?.addTile().then((added) => setTileByHand(!added))}>
              <Typography.Paragraph>
                {t(tileByHand ? "mobile.settings.dash.addTileByHand" : "mobile.settings.dash.addTile")}
              </Typography.Paragraph>
            </SettingsRow>
          )}
        </SettingsSection>
      ) : null}
      {ios ? <IosShortcutsSection /> : null}
      {provider === "chatgpt" ? (
        <View className="gap-3">
          {signInProblem ? (
            <Typography.Paragraph accessibilityRole="alert" type="body-xs" className="px-4 text-danger-text">
              {signInProblem}
            </Typography.Paragraph>
          ) : null}
          <SettingsSection
            footer={t(ios ? "mobile.settings.dash.ios.privacyChatGpt" : "mobile.settings.dash.privacyChatGpt")}
          >
            <SettingsRow
              disclosure={false}
              onPress={() => {
                setSignInProblem(null);
                if (signedIn) {
                  stopDash();
                  chatSignOut();
                  setSignedIn(false);
                  return;
                }
                void chatSignIn().then((problem) => {
                  setSignInProblem(problem);
                  setSignedIn(chatSignedIn());
                });
              }}
            >
              <Typography.Paragraph className={signedIn ? "text-danger-text" : undefined}>
                {t(signedIn ? "mobile.settings.dash.signOut" : "mobile.settings.dash.signIn")}
              </Typography.Paragraph>
            </SettingsRow>
          </SettingsSection>
        </View>
      ) : stored ? (
        <SettingsSection footer={t(PROVIDERS[provider].privacy)}>
          <SettingsRow
            onPress={() => {
              stopDash();
              void change(removeDashKey(provider), null);
            }}
          >
            <Typography.Paragraph className="text-danger-text">
              {t("mobile.settings.dash.removeKey")}
            </Typography.Paragraph>
          </SettingsRow>
        </SettingsSection>
      ) : (
        <View className="gap-3">
          <SheetFormField
            label={t("mobile.settings.dash.key")}
            placeholder={t("mobile.settings.dash.key")}
            value={draft}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            maxLength={512}
            hint={t(PROVIDERS[provider].privacy)}
            onChangeText={setDraft}
          />
          <Button isDisabled={!trimmed} onPress={() => void change(saveDashKey(provider, trimmed), trimmed)}>
            <Button.Label>{t("mobile.settings.dash.saveKey")}</Button.Label>
          </Button>
          <Button variant="ghost" onPress={() => void Linking.openURL(PROVIDERS[provider].keys).catch(() => undefined)}>
            <Button.Label>{t("mobile.settings.dash.getKey")}</Button.Label>
          </Button>
        </View>
      )}
      {phoneControlSupported ? <CloudBrainSection control={control} /> : null}
    </SettingsContent>
  );
}
