import { File, Paths } from "expo-file-system";
import { createDownloadResumable, getContentUriAsync } from "expo-file-system/legacy";
import * as IntentLauncher from "expo-intent-launcher";
import { Linking } from "react-native";
import { supportLog } from "@/features/support/model/support-log";
import { DIRECT_APK_URL, useDirectUpdateState } from "./direct-update";

const GRANT_READ_URI_PERMISSION = 1;
const NEW_TASK = 268435456;

/** Download the newest build with progress and hand it to the system installer. One tap, no browser. */
export async function installDirectApk(): Promise<void> {
  if (useDirectUpdateState.getState().progress !== null) return;
  useDirectUpdateState.setState({ progress: 0, failed: false });
  try {
    const target = new File(Paths.cache, "dani-dex-update.apk");
    if (target.exists) target.delete();
    const download = createDownloadResumable(`${DIRECT_APK_URL}?t=${Date.now()}`, target.uri, {}, (event) => {
      if (event.totalBytesExpectedToWrite > 0) {
        useDirectUpdateState.setState({ progress: event.totalBytesWritten / event.totalBytesExpectedToWrite });
      }
    });
    const result = await download.downloadAsync();
    if (result?.status !== 200) throw new Error(`The download answered ${result?.status ?? "nothing"}.`);
    const apk = new File(result.uri);
    const expected = Number((await fetch(DIRECT_APK_URL, { method: "HEAD" })).headers.get("content-length"));
    if (expected > 0 && apk.size !== expected) {
      apk.delete();
      throw new Error(`The download was incomplete (${apk.size} of ${expected} bytes).`);
    }
    const contentUri = await getContentUriAsync(apk.uri);
    await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
      data: contentUri,
      type: "application/vnd.android.package-archive",
      flags: GRANT_READ_URI_PERMISSION | NEW_TASK,
    });
  } catch (error) {
    useDirectUpdateState.setState({ failed: true });
    supportLog.add(
      "warn",
      "app",
      `The in-app install failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    await Linking.openURL(DIRECT_APK_URL);
  } finally {
    useDirectUpdateState.setState({ progress: null });
  }
}
