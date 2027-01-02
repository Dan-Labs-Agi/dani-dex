import { isAndroid } from "@/shared/lib/platform";
import { glassesController, glassesRunsHere } from "./model/glasses-runtime";
import type { GlassesController } from "./service/glasses-controller";

export type {
  CloudApps,
  GlassesLiveState,
  GlassesSettingsInput,
  GlassesState,
  GlassesStats,
  NearbyGlasses,
} from "./service/types";

/** Android 12 and later, and iOS. Expo Go has no module. */
export const glassesSupported = glassesRunsHere;
/** The battery setting exists on Android only. */
export const glassesHasBatterySetting = isAndroid;

export const glassesNative: GlassesController | null = glassesController;
