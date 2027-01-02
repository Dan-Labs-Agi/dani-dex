import { Image } from "expo-image";
import { View } from "react-native";
import { SettingsContent, SettingsNote } from "@/features/settings/components/settings-content";
import { useText } from "@/shared/lib/text";
import { GlassesBackgroundSection } from "../components/glasses-background-section";
import { GlassesCloudSection } from "../components/glasses-cloud-section";
import { GlassesConnectionSection } from "../components/glasses-connection-section";
import { GlassesGeminiSection } from "../components/glasses-gemini-section";
import { GlassesKeysSection } from "../components/glasses-keys-section";
import { GlassesLogSection } from "../components/glasses-log-section";
import { GlassesScanSection } from "../components/glasses-scan-section";
import { GlassesTestSection } from "../components/glasses-test-section";
import { GlassesVoiceSection } from "../components/glasses-voice-section";
import { glassesHasBatterySetting, glassesSupported } from "../glasses-native";
import { useGlasses } from "../model/use-glasses";

const CHIEF = require("../../../../assets/chief/dani-chief.webp");

/**
 * Connects the phone to the Dani glasses. The glasses are a Bluetooth microphone and speaker: the
 * glasses service in `../service` does the work, kept running by Android's foreground service or iOS's
 * Bluetooth background mode, and this screen is the remote that shows its state.
 */
export function GlassesScreen() {
  const { t } = useText();
  const glasses = useGlasses();
  if (!glassesSupported) {
    return (
      <SettingsContent>
        <SettingsNote>{t("mobile.settings.glasses.unsupported")}</SettingsNote>
      </SettingsContent>
    );
  }
  return (
    <SettingsContent>
      <View className="items-center py-2">
        <Image source={CHIEF} contentFit="contain" style={{ width: 120, height: 135 }} accessibilityLabel="Chief" />
      </View>
      <GlassesConnectionSection glasses={glasses} />
      <GlassesScanSection glasses={glasses} />
      <GlassesGeminiSection glasses={glasses} />
      <GlassesVoiceSection glasses={glasses} />
      <GlassesKeysSection glasses={glasses} />
      <GlassesCloudSection glasses={glasses} />
      {glassesHasBatterySetting ? <GlassesBackgroundSection glasses={glasses} /> : null}
      <GlassesTestSection glasses={glasses} />
      <GlassesLogSection log={glasses.log} />
    </SettingsContent>
  );
}
