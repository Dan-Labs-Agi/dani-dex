import type { MobileTranslate } from "@dani-dex/i18n/mobile";
import { Button, Typography } from "heroui-native";
import { useState } from "react";
import { View } from "react-native";
import { SettingsNote, SettingsSection } from "@/features/settings/components/settings-content";
import { haptics } from "@/shared/lib/haptics";
import { isIOS } from "@/shared/lib/platform";
import { useText } from "@/shared/lib/text";
import { glassesNative, type NearbyGlasses } from "../glasses-native";
import type { GlassesController } from "../model/use-glasses";

const SCAN_SECONDS = 8;

type ScanStatus = "idle" | "scanning" | "done" | "bluetoothOff" | "denied" | "failed";

function errorCode(error: unknown): string {
  return typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
}

function statusMessage(t: MobileTranslate, status: ScanStatus, count: number): string | null {
  if (status === "scanning") return t("mobile.settings.glasses.scan.scanning");
  if (status === "bluetoothOff") return t("mobile.settings.glasses.scan.bluetoothOff");
  if (status === "denied")
    return t(isIOS ? "mobile.settings.glasses.scan.deniedIos" : "mobile.settings.glasses.scan.denied");
  if (status === "failed") return t("mobile.settings.glasses.scan.failed");
  if (status === "done" && count === 0) return t("mobile.settings.glasses.scan.none");
  return null;
}

function kindText(t: MobileTranslate, kind: NearbyGlasses["kind"]): string {
  if (kind === "dani") return t("mobile.settings.glasses.scan.kind.dani");
  return t("mobile.settings.glasses.scan.kind.dan");
}

function failureStatus(error: unknown): ScanStatus {
  const code = errorCode(error);
  if (code === "E_BLUETOOTH_OFF") return "bluetoothOff";
  if (code === "E_PERMISSION") return "denied";
  return "failed";
}

/** Scans for glasses and lists what Bluetooth really heard. The user connects to one of them here. */
export function GlassesScanSection({ glasses }: { glasses: GlassesController }) {
  const { t } = useText();
  const [status, setStatus] = useState<ScanStatus>("idle");
  const [found, setFound] = useState<NearbyGlasses[]>([]);
  const connected = glasses.state?.glassesConnected === true;

  const scan = async () => {
    const native = glassesNative;
    if (!native || status === "scanning") return;
    void haptics.selection();
    if (!(await glasses.ensurePermissions())) {
      setStatus("denied");
      return;
    }
    setStatus("scanning");
    setFound([]);
    try {
      setFound(await native.scanNearby(SCAN_SECONDS));
      setStatus("done");
    } catch (error) {
      setStatus(failureStatus(error));
    }
  };

  const message = statusMessage(t, status, found.length);
  return (
    <SettingsSection title={t("mobile.settings.glasses.scan.title")}>
      <View className="gap-3 px-4 py-3">
        <Button variant="secondary" isDisabled={status === "scanning"} onPress={() => void scan()}>
          <Button.Label>{t("mobile.settings.glasses.scan.button")}</Button.Label>
        </Button>
        {message ? <Typography.Paragraph>{message}</Typography.Paragraph> : null}
        {found.map((device) => (
          <View key={device.address} className="gap-1">
            <Typography.Paragraph>{device.name || t("mobile.settings.glasses.scan.unnamed")}</Typography.Paragraph>
            <Typography.Paragraph type="body-sm">
              {kindText(t, device.kind)}
              {" · "}
              {t("mobile.settings.glasses.scan.signal", { rssi: device.rssi })}
            </Typography.Paragraph>
            {!connected ? (
              <Button size="sm" onPress={() => void glasses.connectTo(device.address)}>
                <Button.Label>{t("mobile.settings.glasses.connect")}</Button.Label>
              </Button>
            ) : null}
          </View>
        ))}
      </View>
      {status === "done" && found.some((device) => device.kind === "dan") ? (
        <SettingsNote>{t("mobile.settings.glasses.scan.kind.dan")}</SettingsNote>
      ) : null}
    </SettingsSection>
  );
}
