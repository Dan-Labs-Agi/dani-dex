import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { type ProviderLogoVariant, providerLogoShape } from "./provider-logo-shape";

export type { ProviderLogoVariant } from "./provider-logo-shape";

export interface ProviderLogoProps {
  provider: ProviderLogoVariant;
  class?: JSX.SvgSVGAttributes<SVGSVGElement>["class"];
}

const APP_MARK_URL = new URL("./app-mark.png", import.meta.url).href;

export function ProviderLogo(props: ProviderLogoProps) {
  const drawn = () => (props.provider === "dani" || props.provider === "openbot" ? null : props.provider);
  return (
    <Show
      when={drawn()}
      keyed
      fallback={
        <svg class={props.class} viewBox="0 0 240 240" aria-hidden="true" data-provider={props.provider}>
          <image href={APP_MARK_URL} width="240" height="240" />
        </svg>
      }
    >
      {(provider) => {
        const shape = providerLogoShape(provider);
        return (
          <svg class={props.class} viewBox={shape.viewBox} aria-hidden="true" data-provider={provider}>
            {shape.paths.map((path) => (
              <path d={path.d} opacity={path.opacity} fill-rule={path.evenOdd ? "evenodd" : undefined} />
            ))}
          </svg>
        );
      }}
    </Show>
  );
}
