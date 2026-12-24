import type { JSX } from "@solidjs/web";
import { createContext, useContext } from "solid-js";

const AmbientMotionContext = createContext<(() => boolean) | null>(null);

export const AMBIENT_MOTION_PAUSED_ATTRIBUTE = "data-dani-ambient-motion-paused";

export function AmbientMotion(props: { when: boolean; children: JSX.Element }): JSX.Element {
  return <AmbientMotionContext value={() => props.when}>{props.children}</AmbientMotionContext>;
}

export function useAmbientMotion(withoutProvider: () => boolean = () => true): () => boolean {
  return useContext(AmbientMotionContext) ?? withoutProvider;
}
