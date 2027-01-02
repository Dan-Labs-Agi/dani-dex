import { requireOptionalNativeModule } from "expo";
import { AppState, Platform } from "react-native";
import { isAndroid, isIOS } from "@/shared/lib/platform";
import { untilForeground } from "@/shared/lib/until-foreground";
import { GlassesController } from "../service/glasses-controller";
import type { GlassesDevice } from "../service/platform";
import {
  androidGlassesDevice,
  type GlassesAndroid,
  registerGlassesTask,
  requestAndroidPermissions,
} from "./glasses-device";
import { type GlassesIos, iosGlassesDevice, requestIosPermissions } from "./glasses-device-ios";

interface Bound {
  device(): GlassesDevice;
  requestPermissions(): Promise<boolean>;
}

/** Null where the module is missing, and on Android before 12, which lacks the Bluetooth permissions. */
function bind(): Bound | null {
  if (isAndroid && Number(Platform.Version) >= 31) {
    const native = requireOptionalNativeModule<GlassesAndroid>("DaniDexGlasses");
    if (!native) return null;
    registerGlassesTask();
    return { device: () => androidGlassesDevice(native), requestPermissions: requestAndroidPermissions };
  }
  if (isIOS) {
    const native = requireOptionalNativeModule<GlassesIos>("DaniDexGlasses");
    if (!native) return null;
    return { device: () => iosGlassesDevice(native), requestPermissions: () => requestIosPermissions(native) };
  }
  return null;
}

const bound = bind();

export const glassesRunsHere = bound !== null;
export const requestGlassesPermissions = async (): Promise<boolean> => (await bound?.requestPermissions()) ?? false;

/** One for the app: it holds the running service, also while no screen shows it. */
export const glassesController: GlassesController | null = bound
  ? new GlassesController(bound.device(), () => true)
  : null;

/** The system may have killed the app while the glasses were in use: connect again when it returns. */
export function installGlasses(): void {
  const controller = glassesController;
  if (!controller) return;
  void untilForeground().then(() => controller.resume());
  AppState.addEventListener("change", (state) => {
    if (state === "active") void controller.resume();
  });
}
