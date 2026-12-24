import { composioLogoUrl } from "@dani-dex/contracts/composio-apps";
import { Puzzle } from "@dani-dex/ui";
import { createSignal, For, onSettled, Show } from "solid-js";
import { documentColorScheme } from "../../document-color-scheme";
import { observeOnScreen } from "../../on-screen";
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

const MARK_WAIT_MS = 1_000;
const ADDRESS_WAIT_MS = 4_000;

function LogoImage(props: {
  url: string;
  waitMs: number;
  class: string;
  onLoad: () => void;
  onError: () => void;
  onLate: () => void;
}) {
  let image: HTMLImageElement | undefined;
  onSettled(() => {
    if (!image) return;
    let timer: number | undefined;
    const leaveScreen = observeOnScreen(image, (onScreen) => {
      window.clearTimeout(timer);
      if (onScreen) timer = window.setTimeout(() => props.onLate(), props.waitMs);
    });
    return () => {
      leaveScreen();
      window.clearTimeout(timer);
    };
  });
  return (
    <img
      ref={(element) => {
        image = element;
      }}
      class={props.class}
      src={props.url}
      alt=""
      loading="lazy"
      draggable={false}
      onLoad={() => props.onLoad()}
      onError={() => props.onError()}
    />
  );
}

export function ComposioLogo(props: { app: AppLogoSource | null | undefined; class?: string | undefined }) {
  const [failed, setFailed] = createSignal<readonly string[]>([]);
  const [loaded, setLoaded] = createSignal<readonly string[]>([]);
  const [late, setLate] = createSignal<readonly string[]>([]);
  const bundledMark = () => BUNDLED_APP_MARKS.get(props.app?.bundledMark ?? props.app?.composioSlug ?? "");
  const composioUrl = () => {
    const slug = props.app?.composioSlug;
    return slug ? composioLogoUrl(slug, documentColorScheme() === "dark") : null;
  };
  const sources = () =>
    [composioUrl(), bundledMark() ? null : props.app?.iconUrl].flatMap((url) =>
      url && !failed().includes(url) ? [url] : [],
    );
  const shown = () => sources().find((url) => loaded().includes(url) || !late().includes(url));
  const requested = () => {
    const last = shown();
    return last ? sources().slice(0, sources().indexOf(last) + 1) : sources();
  };
  const fullSquare = (url: string) => {
    const name = url === composioUrl() ? props.app?.composioSlug : url;
    return Boolean(name && FULL_SQUARE_LOGOS.has(name));
  };
  return (
    <>
      <For each={requested()}>
        {(url) => (
          <LogoImage
            url={url}
            waitMs={bundledMark() ? MARK_WAIT_MS : ADDRESS_WAIT_MS}
            class={cx(
              "composio-logo",
              fullSquare(url) && "composio-logo-full",
              url !== shown() && "composio-logo-waiting",
              props.class,
            )}
            onLoad={() => setLoaded((urls) => [...urls, url])}
            onError={() => setFailed((urls) => [...urls, url])}
            onLate={() => setLate((urls) => [...urls, url])}
          />
        )}
      </For>
      <Show when={shown() === undefined}>
        <Show when={bundledMark()} fallback={<Puzzle class={cx(props.class)} aria-hidden="true" />} keyed>
          {(Mark) => <Mark class={cx("composio-logo composio-logo-full", props.class)} />}
        </Show>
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
