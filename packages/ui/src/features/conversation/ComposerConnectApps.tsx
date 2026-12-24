import { Button, LabelTooltip, LabelTooltipTrigger } from "@dani-dex/ui";
import { useText } from "@dani-dex/ui/text";
import { createMemo, For, Show } from "solid-js";
import { ComposioLogo } from "../connectors/ComposioLogo";

export interface ComposerConnectAppsProps {
  apps: readonly { name: string; slug: string }[];
  connected: boolean;
  onOpen: () => void;
}

const LOGO_LIMIT = 3;
const NAME_LIMIT = 8;

export function ComposerConnectApps(props: ComposerConnectAppsProps) {
  const { t, format } = useText();
  const logos = createMemo(() => props.apps.slice(0, LOGO_LIMIT));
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
            <For each={logos()} keyed={(app) => app.slug}>
              {(app) => <ComposioLogo app={{ composioSlug: app().slug }} />}
            </For>
            <Show when={more() > 0}>
              <span class="composer-strip-more">{t("composer.connectApps.more", { count: more() })}</span>
            </Show>
          </span>
        </Show>
        <span>{t("composer.connectApps")}</span>
      </LabelTooltipTrigger>
    </LabelTooltip>
  );
}
