import { composioLogoUrl } from "@dani-dex/contracts/composio-apps";
import { Puzzle } from "@dani-dex/ui";
import { createSignal, Show } from "solid-js";
import { documentColorScheme } from "../../document-color-scheme";
import { cx } from "../../utils";
import { BUNDLED_APP_MARKS } from "../settings/brand-marks";
import { LogoTile, type LogoTileSize } from "../settings/IntegrationLayout";
import fullSquareLogos from "./full-square-logos.json";

export interface AppLogoSource {
  composioSlug: string | null;
  iconUrl?: string | null | undefined;
  bundledMark?: string | undefined;
}

const FULL_SQUARE_LOGOS: ReadonlySet<string> = new Set(fullSquareLogos);

export function ComposioLogo(props: { app: AppLogoSource | null | undefined; class?: string | undefined }) {
  const [failed, setFailed] = createSignal<readonly string[]>([]);
  const [loaded, setLoaded] = createSignal<string | null>(null);
  const bundledMark = () => BUNDLED_APP_MARKS.get(props.app?.bundledMark ?? props.app?.composioSlug ?? "");
  const composioUrl = () => {
    const slug = props.app?.composioSlug;
    return slug ? composioLogoUrl(slug, documentColorScheme() === "dark") : null;
  };
  const src = () =>
    [composioUrl(), bundledMark() ? null : props.app?.iconUrl].find((url) => url && !failed().includes(url)) ?? null;
  const fullSquare = () => {
    const name = src() === composioUrl() ? props.app?.composioSlug : src();
    return Boolean(name && FULL_SQUARE_LOGOS.has(name));
  };
  const standIn = () => (src() === null || src() !== loaded() ? bundledMark() : undefined);
  return (
    <>
      <Show when={src()} keyed>
        {(url) => (
          <img
            class={cx(
              "composio-logo",
              fullSquare() && "composio-logo-full",
              standIn() && "composio-logo-loading",
              props.class,
            )}
            src={url}
            alt=""
            loading={bundledMark() ? "eager" : "lazy"}
            draggable={false}
            onLoad={() => setLoaded(url)}
            onError={() => setFailed((urls) => [...urls, url])}
          />
        )}
      </Show>
      <Show when={standIn()} keyed>
        {(Mark) => (
          <Mark class={cx("composio-logo composio-logo-full", src() && "composio-logo-stand-in", props.class)} />
        )}
      </Show>
      <Show when={src() === null && !bundledMark()}>
        <Puzzle class={props.class} aria-hidden="true" />
      </Show>
    </>
  );
}

export function ComposioLogoTile(props: {
  app: AppLogoSource | null | undefined;
  size?: LogoTileSize | undefined;
  class?: string | undefined;
}) {
  return (
    <LogoTile size={props.size} class={props.class}>
      <ComposioLogo app={props.app} />
    </LogoTile>
  );
}
