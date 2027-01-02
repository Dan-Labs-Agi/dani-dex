import { Button, Typography } from "heroui-native";
import { Alert, View } from "react-native";
import { useUniwind } from "uniwind";
import { SettingsRow, SettingsSection } from "@/features/settings/components/settings-content";
import { SettingsSwitch } from "@/features/settings/components/settings-controls";
import { haptics } from "@/shared/lib/haptics";
import { useText } from "@/shared/lib/text";
import { glassesHasWakeWord, glassesNative } from "../glasses-native";
import type { GlassesController } from "../model/use-glasses";

/** "Hey Dani", what the glasses microphone is doing, and a phone task that waits for review. */
export function GlassesVoiceSection({ glasses }: { glasses: GlassesController }) {
  const { t } = useText();
  const { theme } = useUniwind();
  const { state, ensurePermissions } = glasses;
  const connected = state?.glassesConnected === true;
  const handsFree = state?.handsFree === true;
  const hasKey = state?.hasApiKey === true || state?.hasOpenAiKey === true;

  const enable = async () => {
    if (await ensurePermissions()) await glassesNative?.setHandsFree(true);
  };

  const change = (enabled: boolean) => {
    if (!enabled) return void glassesNative?.setHandsFree(false);
    // A spoken wake phrase starts a conversation that the provider bills, so ask first.
    Alert.alert(t("mobile.settings.glasses.voice.confirmTitle"), t("mobile.settings.glasses.voice.confirmBody"), [
      { text: t("mobile.settings.glasses.voice.confirmCancel"), style: "cancel" },
      { text: t("mobile.settings.glasses.voice.confirmEnable"), onPress: () => void enable() },
    ]);
  };

  return (
    <SettingsSection
      title={t("mobile.settings.glasses.voice.title")}
      footer={t(
        glassesHasWakeWord ? "mobile.settings.glasses.voice.footer" : "mobile.settings.glasses.voice.footerIos",
      )}
    >
      {glassesHasWakeWord ? (
        <SettingsRow>
          <SettingsSwitch
            value={handsFree}
            disabled={!handsFree && !(connected && hasKey)}
            label={t("mobile.settings.glasses.voice.handsFree")}
            dark={theme === "dark"}
            onValueChange={change}
          />
        </SettingsRow>
      ) : null}
      {state?.voiceStatus ? (
        <View className="px-4 py-3">
          <Typography.Paragraph type="body-sm" accessibilityLiveRegion="polite">
            {state.voiceStatus}
          </Typography.Paragraph>
        </View>
      ) : null}
      {state?.pendingTask ? (
        <View className="gap-2 px-4 py-3">
          <Typography type="body-xs" className="text-grouped-secondary">
            {t("mobile.settings.glasses.voice.task")}
          </Typography>
          <Typography.Paragraph>{state.pendingTask}</Typography.Paragraph>
          <View className="flex-row gap-2">
            <Button
              className="flex-1"
              onPress={() => {
                void haptics.selection();
                void glassesNative?.approveTask();
              }}
            >
              <Button.Label>{t("mobile.settings.glasses.voice.run")}</Button.Label>
            </Button>
            <Button
              variant="secondary"
              onPress={() => {
                void haptics.selection();
                void glassesNative?.declineTask();
              }}
            >
              <Button.Label>{t("mobile.settings.glasses.voice.decline")}</Button.Label>
            </Button>
          </View>
        </View>
      ) : null}
    </SettingsSection>
  );
}
