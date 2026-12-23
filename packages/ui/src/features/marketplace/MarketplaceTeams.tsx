import { Button, Heading, Text, UsersRound } from "@dani-dex/ui";
import { useText } from "@dani-dex/ui/text";
import { For, Match, Switch } from "solid-js";
import type { BrowseLists } from "./MarketplaceBrowse";
import { MarketplaceSearch } from "./MarketplaceSkills";
import type { MarketplaceScope } from "./marketplace-view";

export function MarketplaceTeams(props: { scope: MarketplaceScope; lists: BrowseLists }) {
  const { t } = useText();
  const catalog = () => props.lists.teamCatalog;
  return (
    <div class="marketplace-view marketplace-browse">
      <header class="marketplace-browse-head">
        <div class="marketplace-browse-copy">
          <Heading as="h3" size="lg">
            {t("marketplace.tab.teams")}
          </Heading>
          <Text as="p" variant="body" tone="muted">
            {t("marketplace.team.description")}
          </Text>
        </div>
        <div class="marketplace-toolbar">
          <MarketplaceSearch nav={props.scope.nav} />
        </div>
      </header>
      <Switch>
        <Match when={catalog().status() === "loading"}>
          <Text as="p" role="status" tone="muted">
            {t("marketplace.team.loading")}
          </Text>
        </Match>
        <Match when={catalog().status() === "failed"}>
          <Text as="p" role="alert">
            {t("marketplace.team.loadFailed")}
          </Text>
          <Button type="button" variant="outline" onClick={() => catalog().retry()}>
            {t("common.retry")}
          </Button>
        </Match>
        <Match when={props.lists.teams().length === 0}>
          <Text as="p" tone="muted">
            {t("marketplace.team.empty")}
          </Text>
        </Match>
        <Match when={props.lists.teams().length > 0}>
          <div class="marketplace-skill-featured-grid">
            <For each={props.lists.teams()} keyed={(team) => team.id}>
              {(team) => (
                <article class="marketplace-card marketplace-agent-feature">
                  <Button
                    type="button"
                    variant="ghost"
                    class="marketplace-hitarea"
                    aria-label={t("marketplace.open", { name: team().name })}
                    onClick={() => props.scope.nav.go({ kind: "team", blueprint: team() })}
                  />
                  <div class="marketplace-card-head">
                    <span class="marketplace-avatar" data-size="lg">
                      <UsersRound aria-hidden="true" />
                    </span>
                  </div>
                  <Heading as="h4" size="sm" class="marketplace-card-name">
                    {team().name}
                  </Heading>
                  <Text as="p" variant="body-sm" class="marketplace-card-body">
                    {team().tagline}
                  </Text>
                  <div class="marketplace-card-foot">
                    <Text as="span" variant="caption" tone="muted">
                      {t("marketplace.team.members", { count: team().agents.length })}
                    </Text>
                    <Text as="span" variant="caption" tone="muted">
                      {team().tags.join(" · ")}
                    </Text>
                  </div>
                </article>
              )}
            </For>
          </div>
        </Match>
      </Switch>
    </div>
  );
}
