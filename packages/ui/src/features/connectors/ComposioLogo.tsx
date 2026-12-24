import { composioLogoUrl } from "@dani-dex/contracts/composio-apps";
import { Puzzle } from "@dani-dex/ui";
import { createSignal, Show } from "solid-js";
import { documentColorScheme } from "../../document-color-scheme";
import { cx } from "../../utils";
import { LogoTile, type LogoTileSize } from "../settings/IntegrationLayout";

export function ComposioLogo(props: { slug: string | null | undefined; class?: string | undefined }) {
  const [failed, setFailed] = createSignal<string | null>(null);
  const url = () => {
    if (!props.slug) return null;
    const address = composioLogoUrl(props.slug, documentColorScheme() === "dark");
    return address === failed() ? null : address;
  };
  return (
    <Show when={url()} fallback={<Puzzle class={props.class} aria-hidden="true" />} keyed>
      {(src) => (
        <img
          class={cx("composio-logo", props.class)}
          src={src}
          alt=""
          loading="lazy"
          draggable={false}
          onError={() => setFailed(src)}
        />
      )}
    </Show>
  );
}

export function ComposioLogoTile(props: {
  slug: string | null | undefined;
  size?: LogoTileSize | undefined;
  class?: string | undefined;
}) {
  return (
    <LogoTile size={props.size} class={props.class}>
      <ComposioLogo slug={props.slug} />
    </LogoTile>
  );
}
