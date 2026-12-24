import { Button, LabelTooltip, LabelTooltipTrigger, Plug } from "@dani-dex/ui";
import { useText } from "@dani-dex/ui/text";
import { createEffect, createMemo, createStore, For, Show } from "solid-js";
import { PluginIcon } from "../marketplace/PluginIcon";

export interface ComposerConnectAppsProps {
  apps: readonly { name: string; iconUrl: string }[];
  connected: boolean;
  onOpen: () => void;
}

const LOGO_LIMIT = 3;
const NAME_LIMIT = 8;

const [logoLoaded, setLogoLoaded] = createStore<Record<string, boolean>>({});
const loadingLogos = new Set<string>();

function loadLogo(url: string): void {
  if (logoLoaded[url] || loadingLogos.has(url)) return;
  loadingLogos.add(url);
  const settle = (loaded: boolean) => {
    loadingLogos.delete(url);
    setLogoLoaded((draft) => {
      draft[url] = loaded;
    });
  };
  const image = new Image();
  image.onload = () => settle(true);
  image.onerror = () => settle(false);
  image.src = url;
}

export function ComposerConnectApps(props: ComposerConnectAppsProps) {
  const { t, format } = useText();
  const wanted = createMemo(() => props.apps.slice(0, LOGO_LIMIT).map((app) => app.iconUrl));
  createEffect(wanted, (urls) => {
    for (const url of urls) loadLogo(url);
  });
  const logos = createMemo(() =>
    wanted().some((url) => logoLoaded[url] === undefined) ? [] : wanted().filter((url) => logoLoaded[url]),
  );
  const more = () => (props.connected ? props.apps.length - logos().length : 0);
  const status = createMemo(() => {
    const names = props.apps.slice(0, NAME_LIMIT).map((app) => app.name);
    if (names.length === 0) return undefined;
    if (!props.connected) return t("composer.connectApps.suggested", { names: names.join(t("format.list.separator")) });
    const others = props.apps.length - names.length;
    return t("composer.connectApps.connected", {
      names: format.list(others > 0 ? [...names, t("composer.connectApps.others", { count: others })] : names),
    });
  });
  const label = () => {
    const text = status();
    return text && props.connected ? t("composer.connectApps.label", { status: text }) : text;
  };
  return (
    <LabelTooltip content={status()} class="composer-apps-tooltip" disabled={status() === undefined}>
      <LabelTooltipTrigger
        as={Button}
        variant="ghost"
        size="xs"
        class="composer-strip-button composer-strip-apps"
        aria-label={label()}
        onClick={() => props.onOpen()}
      >
        <Show when={logos().length > 0}>
          <span class="composer-strip-logos" data-connected={props.connected ? "" : undefined} aria-hidden="true">
            <For each={logos()}>{(url) => <PluginIcon iconUrl={url} />}</For>
            <Show when={more() > 0}>
              <span class="composer-strip-more">{t("composer.connectApps.more", { count: more() })}</span>
            </Show>
          </span>
        </Show>
        <Plug aria-hidden="true" />
        <span>{t("composer.connectApps")}</span>
      </LabelTooltipTrigger>
    </LabelTooltip>
  );
}
