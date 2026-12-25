import { Button, Typography } from "heroui-native";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  BUILD_SHA,
  checkDirectUpdate,
  useDirectUpdatePolling,
  useDirectUpdateState,
} from "@/features/app-update/model/direct-update";
import { installDirectApk } from "@/features/app-update/model/install-apk";
import { isAndroid } from "@/shared/lib/platform";

/** Shows on every screen, connected to a computer or not, when a newer Android build is published. */
export function DirectUpdateBanner() {
  useDirectUpdatePolling();
  const insets = useSafeAreaInsets();
  const latest = useDirectUpdateState((state) => state.latest);
  const progress = useDirectUpdateState((state) => state.progress);
  const failed = useDirectUpdateState((state) => state.failed);
  if (!isAndroid || !latest) return null;
  const busy = progress !== null;
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { justifyContent: "flex-end" }]}>
      <View
        className="mx-4 gap-2 rounded-2xl bg-surface p-4"
        style={{ marginBottom: insets.bottom + 12, elevation: 8 }}
        accessibilityRole="alert"
      >
        <Typography.Heading type="h4">A new version of Dani Dex is ready</Typography.Heading>
        <Typography.Paragraph className="text-text-secondary">
          {busy
            ? `Downloading ${Math.round((progress ?? 0) * 100)}%`
            : failed
              ? "The download did not finish. Tap to try again."
              : `Update to ${latest}. It installs over this app and keeps your data.`}
        </Typography.Paragraph>
        <Button isDisabled={busy} onPress={() => void installDirectApk()}>
          {busy ? "Downloading" : "Update now"}
        </Button>
      </View>
    </View>
  );
}

export function currentBuildLabel(): string {
  return BUILD_SHA ? BUILD_SHA.slice(0, 7) : "development";
}

export { checkDirectUpdate };
