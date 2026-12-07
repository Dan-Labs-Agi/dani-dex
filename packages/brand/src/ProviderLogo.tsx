import type { JSX } from "@solidjs/web";
import { type ProviderLogoVariant, providerLogoShape } from "./provider-logo-shape";

export type { ProviderLogoVariant } from "./provider-logo-shape";

export interface ProviderLogoProps {
  provider: ProviderLogoVariant;
  class?: JSX.SvgSVGAttributes<SVGSVGElement>["class"];
}

const APP_MARK_URL = new URL("./app-mark.png", import.meta.url).href;

export function ProviderLogo(props: ProviderLogoProps) {
  if (props.provider === "dani" || props.provider === "openbot") {
    return (
      <svg class={props.class} viewBox="0 0 240 240" aria-hidden="true" data-provider={props.provider}>
        <image href={APP_MARK_URL} width="240" height="240" />
      </svg>
    );
  }
  const shape = () => providerLogoShape(props.provider);
  return (
    <svg class={props.class} viewBox={shape().viewBox} aria-hidden="true" data-provider={props.provider}>
      {shape().paths.map((path) => (
        <path d={path.d} opacity={path.opacity} fill-rule={path.evenOdd ? "evenodd" : undefined} />
      ))}
    </svg>
  );
}
