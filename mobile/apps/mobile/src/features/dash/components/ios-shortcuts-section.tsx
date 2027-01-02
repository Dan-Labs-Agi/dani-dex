import { Typography } from "heroui-native";
import { Platform } from "react-native";
import { SettingsRow, SettingsSection } from "@/features/settings/components/settings-content";
import { useText } from "@/shared/lib/text";

/** Ways to start Dash from outside the app, as far as this iOS version has them. */
export function IosShortcutsSection() {
  const { t } = useText();
  const version = Number.parseInt(String(Platform.Version), 10);
  return (
    <SettingsSection title={t("mobile.settings.dash.ios.start")} footer={t("mobile.settings.dash.ios.startHint")}>
      <SettingsRow>
        <Typography.Paragraph>
          {t(version >= 17 ? "mobile.settings.dash.ios.widget" : "mobile.settings.dash.ios.widgetOpens")}
        </Typography.Paragraph>
      </SettingsRow>
      {version >= 18 ? (
        <SettingsRow>
          <Typography.Paragraph>{t("mobile.settings.dash.ios.controlCenter")}</Typography.Paragraph>
        </SettingsRow>
      ) : null}
      <SettingsRow>
        <Typography.Paragraph>
          {t(version >= 26 ? "mobile.settings.dash.ios.siri" : "mobile.settings.dash.ios.shortcuts")}
        </Typography.Paragraph>
      </SettingsRow>
    </SettingsSection>
  );
}
