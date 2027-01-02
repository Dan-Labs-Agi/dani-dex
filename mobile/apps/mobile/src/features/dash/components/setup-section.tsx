import { Typography } from "heroui-native";
import { Linking, Platform } from "react-native";
import { SettingsRow, SettingsSection } from "@/features/settings/components/settings-content";
import { useText } from "@/shared/lib/text";
import { dashNative } from "../model/dash-native";
import { isSamsung } from "../model/setup-guide";

/** The steps to turn Dash Controls on, including what to do when Android blocks a sideloaded app. */
export function SetupSection() {
  const { t } = useText();
  const { Manufacturer = "", Brand = "" } = Platform.OS === "android" ? Platform.constants : {};
  return (
    <SettingsSection
      title={t("mobile.settings.dash.setup")}
      footer={t(
        isSamsung(Manufacturer, Brand) ? "mobile.settings.dash.setupSamsung" : "mobile.settings.dash.setupAndroid",
      )}
    >
      <SettingsRow onPress={() => dashNative?.openSettings()}>
        <Typography.Paragraph>{t("mobile.settings.dash.enableControl")}</Typography.Paragraph>
      </SettingsRow>
      <SettingsRow onPress={() => void Linking.openSettings()}>
        <Typography.Paragraph>{t("mobile.settings.dash.appInfo")}</Typography.Paragraph>
      </SettingsRow>
    </SettingsSection>
  );
}
