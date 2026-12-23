import { Blocks, BookOpen, Bot, Button, Sparkles, UsersRound } from "@dani-dex/ui";
import { useText } from "@dani-dex/ui/text";
import { Dynamic } from "@solidjs/web";
import { For, Show } from "solid-js";
import type { BrowseLists } from "./MarketplaceBrowse";
import {
  MARKETPLACE_TAB_LABEL,
  MARKETPLACE_TABS,
  type MarketplaceScope,
  type MarketplaceTab,
} from "./marketplace-view";

const TAB_ICON = { apps: Blocks, agents: Bot, personas: Sparkles, teams: UsersRound, skills: BookOpen } as const;

export function MarketplaceNav(props: { scope: MarketplaceScope; lists: BrowseLists }) {
  const { t } = useText();
  const nav = () => props.scope.nav;
  const kindCurrent = (tab: MarketplaceTab) => {
    const view = nav().state.stack.at(-1);
    if (nav().state.tab !== tab || !view) return undefined;
    return view.kind === "browse" ? ("page" as const) : ("location" as const);
  };
  return (
    <aside class="marketplace-nav" aria-labelledby="marketplace-nav-title">
      <h2 id="marketplace-nav-title" class="marketplace-nav-title" tabindex={-1}>
        {t("marketplace.title")}
      </h2>
      <nav aria-label={t("marketplace.kinds")}>
        <ul class="settings-modal-nav marketplace-nav-list">
          <For
            each={MARKETPLACE_TABS.filter(
              (tab) =>
                (tab !== "teams" || props.scope.model.listTeamBlueprints) &&
                (tab !== "personas" || props.scope.model.personas),
            )}
          >
            {(tab) => (
              <li>
                <Button
                  type="button"
                  variant="ghost"
                  class="settings-modal-nav-item marketplace-nav-item"
                  data-cuelume-tap="select"
                  aria-current={kindCurrent(tab)}
                  onClick={() => nav().show(tab)}
                >
                  <Dynamic component={TAB_ICON[tab]} aria-hidden="true" />
                  <span>{t(MARKETPLACE_TAB_LABEL[tab])}</span>
                  <Show when={tab !== "personas" && props.lists.searching()}>
                    <span class="marketplace-nav-count">{props.lists.countLabel(tab)}</span>
                  </Show>
                </Button>
              </li>
            )}
          </For>
        </ul>
      </nav>
    </aside>
  );
}
