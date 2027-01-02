import { requireOptionalNativeModule } from "expo";
import { AppState, Platform } from "react-native";
import { isAndroid } from "@/shared/lib/platform";
import { untilForeground } from "@/shared/lib/until-foreground";
import { GlassesController } from "../service/glasses-controller";
import { androidGlassesDevice, type GlassesAndroid, registerGlassesTask } from "./glasses-device";

const native = isAndroid ? requireOptionalNativeModule<GlassesAndroid>("DaniDexGlasses") : null;

/** The glasses need the Bluetooth permissions of Android 12, so older phones have no glasses screen. */
export const glassesRunsHere = native !== null && Number(Platform.Version) >= 31;

if (glassesRunsHere) registerGlassesTask();

/** One for the app: it holds the running service, also while no screen shows it. */
export const glassesController: GlassesController | null =
  native && glassesRunsHere ? new GlassesController(androidGlassesDevice(native), () => true) : null;

/** Android may have killed the app while the glasses were in use: connect again when it returns. */
export function installGlasses(): void {
  const controller = glassesController;
  if (!controller) return;
  void untilForeground().then(() => controller.resume());
  AppState.addEventListener("change", (state) => {
    if (state === "active") void controller.resume();
  });
}
