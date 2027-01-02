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

/** Only Android 12 and later builds that have the module. Expo Go and iOS have none. */
export const glassesSupported = glassesRunsHere;

export const glassesNative: GlassesController | null = glassesController;
