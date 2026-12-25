import { useUniwind } from "uniwind";

import { SPLASH_EASE_IN_OUT } from "@/shared/lib/splash-motion";

export const BLOUB_RADIUS = 40;
export const BLOUB_MOVE_MS = 560;
export const BLOUB_MOVE = { duration: BLOUB_MOVE_MS, easing: SPLASH_EASE_IN_OUT };
const FULL_EYES_SHARE = 0.65;
const MIN_EYES_SCALE = 0.3;
const EYES_FADE_SPAN = 80;
const STAGE_BODY = "#0b0b0d";
const STAGE_LIGHT = "#3a2a66";

export function bloubGradient(light: string, body: string): string {
  return `radial-gradient(120% 70% at 18% 0%, ${light} 0%, ${body} 58%)`;
}

export function useBloubColors() {
  const dark = useUniwind().theme === "dark";
  return {
    dark,
    eye: "#ffffff",
    body: STAGE_BODY,
    light: STAGE_LIGHT,
    dimBody: STAGE_BODY,
    dimLight: STAGE_LIGHT,
  };
}

export function bloubEyesFrame(edge: number, height: number, top: number) {
  "worklet";
  const visible = Math.min(Math.max(edge, 0), height);
  return {
    opacity: Math.min(Math.max((visible - top) / EYES_FADE_SPAN, 0), 1),
    center: Math.max(visible / 2, top + (visible - top) * 0.45),
    scale: Math.min(Math.max(visible / (FULL_EYES_SHARE * height), MIN_EYES_SCALE), 1),
  };
}
